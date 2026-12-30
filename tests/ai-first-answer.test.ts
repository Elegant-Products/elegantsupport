import { env } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Id, Message } from "../src/shared/types";
import { answerNewConversation, FIRST_ANSWER_JOB } from "../src/worker/ai/first-answer";
import { agents, aiFirstAnswers, aiUsage, jobs, outbox } from "../src/worker/db/schema";
import { readAiSettings } from "../src/worker/domain/ai-settings";
import { createCustomerConversation } from "../src/worker/domain/customer-conversations";
import { getFullTicket } from "../src/worker/domain/ticket-records";
import { writeSettingsDocument } from "../src/worker/domain/workspace-settings";
import { jobHandlers } from "../src/worker/jobs/handlers";
import { runDueJobs } from "../src/worker/jobs/run-jobs";
import { addCheckoutArticle, API_KEY, modelAnswer, stubProvider, turnOnAi, turnOnAiWithoutKey } from "./support/ai-world";
import { addMailbox } from "./support/knowledge-base-world";
import { addAgent, addTicket, addWorkspace, callApi, db, jsonRequest, signInAs } from "./support/world";

afterEach(() => {
  vi.restoreAllMocks();
});

const QUESTION = "Since the update my checkout button is greyed out. What should I do?";

/** A workspace whose AI teammate replies on its own, with a mailbox and an article about the checkout button. */
async function resolvingWorkspace() {
  const workspaceId = await addWorkspace("Lumen Plugins");
  await addMailbox(workspaceId);
  await turnOnAi(workspaceId, { mode: "resolve_simple" });
  const article = await addCheckoutArticle(workspaceId);
  return { workspaceId, article };
}

/** A customer writes in, as an email or the contact form does. */
async function customerWritesIn(workspaceId: Id, email = "marco@example.com", subject = "Checkout button greyed out", body = QUESTION): Promise<Id> {
  const conversation = await createCustomerConversation(
    env,
    db,
    workspaceId,
    {
      channel: "email",
      customer: { email, name: "Marco Rossi" },
      subject,
      body,
      attachmentIds: [],
      sentFrom: null,
      turnstilePassed: false,
      widgetVisitorId: null,
    },
    new Date(),
  );
  return conversation.ticketId;
}

async function runJobs(): Promise<void> {
  await runDueJobs(db, env, jobHandlers, new Date());
}

function aiMessages(thread: Message[]): Message[] {
  return thread.filter((message) => message.authorId === "ai");
}

async function firstAnswerJobs(workspaceId: Id) {
  return db
    .select()
    .from(jobs)
    .where(and(eq(jobs.workspaceId, workspaceId), eq(jobs.kind, FIRST_ANSWER_JOB)));
}

describe("queueing", () => {
  it("queues a job for each new customer conversation, and asks the provider only when the job runs", async () => {
    const { workspaceId, article } = await resolvingWorkspace();
    const calls = stubProvider(modelAnswer("Clear your site and CDN caches.", [article.id], "high"));
    await customerWritesIn(workspaceId);
    expect(await firstAnswerJobs(workspaceId)).toHaveLength(1);
    expect(calls).toHaveLength(0);
    await runJobs();
    expect(calls).toHaveLength(1);
  });

  it("queues nothing while the AI teammate only drafts, or is off", async () => {
    const workspaceId = await addWorkspace();
    await addMailbox(workspaceId);
    await customerWritesIn(workspaceId);
    await turnOnAi(workspaceId, { mode: "draft_only" });
    await customerWritesIn(workspaceId);
    expect(await firstAnswerJobs(workspaceId)).toHaveLength(0);
  });
});

describe("answering on its own", () => {
  it("replies as the AI teammate with links to its articles, then leaves the ticket Pending in the AI view", async () => {
    const { workspaceId, article } = await resolvingWorkspace();
    stubProvider(modelAnswer("Clear your site cache and your CDN cache, then reload checkout.", [article.id], "high"));
    const ticketId = await customerWritesIn(workspaceId);
    await runJobs();

    const ticket = await getFullTicket(db, workspaceId, ticketId);
    expect(ticket.status).toBe("pending");
    expect(ticket.assignee).toEqual({ kind: "ai" });
    const [reply] = aiMessages(ticket.messages);
    expect(reply).toMatchObject({ kind: "reply", authorName: "AI teammate" });
    expect(reply.body).toBe(
      `Clear your site cache and your CDN cache, then reload checkout.\n\n- [Checkout button greyed out](${env.APP_URL}/help/articles/${article.slug})`,
    );
    const outcome = await db.query.aiFirstAnswers.findFirst({ where: eq(aiFirstAnswers.ticketId, ticketId) });
    expect(outcome).toMatchObject({ outcome: "answered", reason: "Answered from: Checkout button greyed out" });
    const usage = await db.select().from(aiUsage).where(eq(aiUsage.workspaceId, workspaceId));
    expect(usage[0]).toMatchObject({ feature: "first_answer" });
  });

  it("emails the answer from the workspace, marked as an automatic reply", async () => {
    const { workspaceId, article } = await resolvingWorkspace();
    stubProvider(modelAnswer("Clear your caches.", [article.id], "high"));
    await customerWritesIn(workspaceId, "ava@example.com");
    await runJobs();
    await runJobs();

    const sent = await db
      .select()
      .from(outbox)
      .where(and(eq(outbox.workspaceId, workspaceId), eq(outbox.toAddress, "ava@example.com")));
    expect(sent).toHaveLength(1);
    expect(sent[0].fromAddress).toContain("Lumen Plugins");
    expect(sent[0].headers["Auto-Submitted"]).toBe("auto-replied");
  });
});

describe("handing off", () => {
  it("sends the handoff message, keeps the ticket in Unassigned and notes why, when the model isn't highly confident", async () => {
    const { workspaceId, article } = await resolvingWorkspace();
    stubProvider(modelAnswer("Maybe the cache.", [article.id], "medium"));
    const ticketId = await customerWritesIn(workspaceId);
    await runJobs();

    const ticket = await getFullTicket(db, workspaceId, ticketId);
    expect(ticket.status).toBe("open");
    expect(ticket.assignee).toEqual({ kind: "none" });
    const [reply, note] = aiMessages(ticket.messages);
    expect(reply).toMatchObject({ kind: "reply", body: "Thanks! A teammate will reply soon." });
    expect(note.kind).toBe("note");
    expect(note.body).toContain("rated its answer medium");
    const outcome = await db.query.aiFirstAnswers.findFirst({ where: eq(aiFirstAnswers.ticketId, ticketId) });
    expect(outcome?.outcome).toBe("handed_off");
  });

  it("hands off without asking the model when no article matches", async () => {
    const { workspaceId } = await resolvingWorkspace();
    const calls = stubProvider(modelAnswer("Made up.", [], "high"));
    const ticketId = await customerWritesIn(workspaceId, "marco@example.com", "Gift cards", "Do you sell gift cards for the summer festival?");
    await runJobs();
    expect(calls).toHaveLength(0);
    const note = aiMessages((await getFullTicket(db, workspaceId, ticketId)).messages).at(-1);
    expect(note?.body).toBe("Handed to the team. No help-centre article matches this question.");
  });

  it("hands off when the key is missing or refused, saying so in the note and never logging the key", async () => {
    const { workspaceId } = await resolvingWorkspace();
    await turnOnAiWithoutKey(workspaceId, "resolve_simple");
    stubProvider(modelAnswer("never", [], "high"));
    const ticketId = await customerWritesIn(workspaceId);
    await runJobs();
    const note = aiMessages((await getFullTicket(db, workspaceId, ticketId)).messages).at(-1);
    expect(note?.body).toContain("Add your API key in Settings → AI teammate.");

    vi.restoreAllMocks();
    await turnOnAi(workspaceId, { mode: "resolve_simple" });
    stubProvider({ status: 401 });
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const second = await customerWritesIn(workspaceId, "ava@example.com");
    await runJobs();
    const secondNote = aiMessages((await getFullTicket(db, workspaceId, second)).messages).at(-1);
    expect(secondNote?.body).toContain("didn't accept the API key");
    expect(JSON.stringify(logged.mock.calls)).not.toContain(API_KEY);
  });

  it("sends the handoff message and the note when the knowledge base is off", async () => {
    const { workspaceId } = await resolvingWorkspace();
    await turnOnAi(workspaceId, { mode: "resolve_simple", useKnowledgeBase: false });
    const calls = stubProvider(modelAnswer("never", [], "high"));
    const ticketId = await customerWritesIn(workspaceId);
    await runJobs();
    expect(calls).toHaveLength(0);
    const messages = aiMessages((await getFullTicket(db, workspaceId, ticketId)).messages);
    expect(messages.map((message) => message.kind)).toEqual(["reply", "note"]);
    expect(messages[1].body).toContain("“Answer from the knowledge base” is off");
  });

  it("posts only the note when there's no handoff message", async () => {
    const { workspaceId } = await resolvingWorkspace();
    // The settings screen requires a handoff message in this mode; a host's settings may still lack one.
    const settings = await readAiSettings(db, workspaceId);
    await writeSettingsDocument(db, workspaceId, "ai", { ...settings, handoffMessage: "" }, new Date());
    stubProvider(modelAnswer("Maybe.", [], "low"));
    const ticketId = await customerWritesIn(workspaceId);
    await runJobs();
    const messages = aiMessages((await getFullTicket(db, workspaceId, ticketId)).messages);
    expect(messages.map((message) => message.kind)).toEqual(["note"]);
  });
});

describe("never twice", () => {
  it("replies once, however often the job runs", async () => {
    const { workspaceId, article } = await resolvingWorkspace();
    stubProvider(modelAnswer("Clear your caches.", [article.id], "high"));
    const ticketId = await customerWritesIn(workspaceId);
    await answerNewConversation(env, db, workspaceId, ticketId, new Date());
    await answerNewConversation(env, db, workspaceId, ticketId, new Date());
    await runJobs();
    expect(aiMessages((await getFullTicket(db, workspaceId, ticketId)).messages)).toHaveLength(1);
  });

  it("lets only one of two runs that overlap write anything", async () => {
    const { workspaceId, article } = await resolvingWorkspace();
    stubProvider(modelAnswer("Clear your caches.", [article.id], "high"));
    const ticketId = await customerWritesIn(workspaceId);
    await Promise.all([answerNewConversation(env, db, workspaceId, ticketId, new Date()), answerNewConversation(env, db, workspaceId, ticketId, new Date())]);
    expect(aiMessages((await getFullTicket(db, workspaceId, ticketId)).messages)).toHaveLength(1);
  });
});

describe("staying out", () => {
  it("leaves a conversation a teammate already answered or was assigned", async () => {
    const { workspaceId, article } = await resolvingWorkspace();
    const calls = stubProvider(modelAnswer("Clear your caches.", [article.id], "high"));
    const agent = await addAgent(workspaceId);
    const cookie = await signInAs(agent);

    const answered = await customerWritesIn(workspaceId);
    await callApi(`/tickets/${answered}/messages`, jsonRequest("POST", { kind: "reply", body: "On it!", attachmentIds: [] }, cookie));
    const assigned = await customerWritesIn(workspaceId, "ava@example.com");
    await callApi(`/tickets/${assigned}`, jsonRequest("PATCH", { assignee: { kind: "agent", agentId: agent.agentId } }, cookie));
    await runJobs();

    expect(calls).toHaveLength(0);
    expect(aiMessages((await getFullTicket(db, workspaceId, answered)).messages)).toHaveLength(0);
    expect(aiMessages((await getFullTicket(db, workspaceId, assigned)).messages)).toHaveLength(0);
  });

  it("never answers no-reply or bounce addresses", async () => {
    const { workspaceId, article } = await resolvingWorkspace();
    const calls = stubProvider(modelAnswer("Clear your caches.", [article.id], "high"));
    const fromNoReply = await customerWritesIn(workspaceId, "no-reply@shop.example.com");
    const fromBounce = await customerWritesIn(workspaceId, "MAILER-DAEMON@mail.example.com");
    await runJobs();
    expect(calls).toHaveLength(0);
    expect(aiMessages((await getFullTicket(db, workspaceId, fromNoReply)).messages)).toHaveLength(0);
    expect(aiMessages((await getFullTicket(db, workspaceId, fromBounce)).messages)).toHaveLength(0);
  });

  it("leaves a note instead of emailing a contact form's address that didn't pass the spam check", async () => {
    const { workspaceId, article } = await resolvingWorkspace();
    const calls = stubProvider(modelAnswer("Clear your caches.", [article.id], "high"));
    const conversation = await createCustomerConversation(
      env,
      db,
      workspaceId,
      {
        channel: "widget",
        customer: { email: "stranger@example.com", name: "" },
        subject: "Checkout",
        body: QUESTION,
        attachmentIds: [],
        sentFrom: null,
        turnstilePassed: false,
        widgetVisitorId: null,
      },
      new Date(),
    );
    await runJobs();
    expect(calls).toHaveLength(0);
    const fromAi = aiMessages((await getFullTicket(db, workspaceId, conversation.ticketId)).messages);
    expect(fromAi.map((message) => message.kind)).toEqual(["note"]);
    expect(fromAi[0].body).toContain("didn't email this address");
    const outcome = await db.query.aiFirstAnswers.findFirst({ where: eq(aiFirstAnswers.ticketId, conversation.ticketId) });
    expect(outcome?.outcome).toBe("handed_off");
  });

  it("answers a live chat only while nobody is online", async () => {
    const { workspaceId, article } = await resolvingWorkspace();
    await addAgent(workspaceId);
    const calls = stubProvider(modelAnswer("Clear your caches.", [article.id], "high"));
    const chatId = await addTicket(workspaceId, { chat: "waiting", body: QUESTION });
    await answerNewConversation(env, db, workspaceId, chatId, new Date());
    expect(calls).toHaveLength(0);

    await db.update(agents).set({ availability: "away" }).where(eq(agents.workspaceId, workspaceId));
    await answerNewConversation(env, db, workspaceId, chatId, new Date());
    expect(calls).toHaveLength(1);
  });

  it("does nothing once the mode is back to drafting", async () => {
    const { workspaceId, article } = await resolvingWorkspace();
    const calls = stubProvider(modelAnswer("Clear your caches.", [article.id], "high"));
    await customerWritesIn(workspaceId);
    await turnOnAi(workspaceId, { mode: "draft_only" });
    await runJobs();
    expect(calls).toHaveLength(0);
  });
});

describe("workspace isolation", () => {
  it("can't touch another workspace's ticket, and answers only from the workspace's own articles", async () => {
    const theirs = await resolvingWorkspace();
    const mine = await addWorkspace();
    await addMailbox(mine);
    await turnOnAi(mine, { mode: "resolve_simple" });
    const calls = stubProvider(modelAnswer("Clear your caches.", [theirs.article.id], "high"));

    const theirTicket = await customerWritesIn(theirs.workspaceId);
    await answerNewConversation(env, db, mine, theirTicket, new Date());
    expect(calls).toHaveLength(0);
    expect(aiMessages((await getFullTicket(db, theirs.workspaceId, theirTicket)).messages)).toHaveLength(0);

    const myTicket = await customerWritesIn(mine);
    await answerNewConversation(env, db, mine, myTicket, new Date());
    expect(calls).toHaveLength(0);
    const note = aiMessages((await getFullTicket(db, mine, myTicket)).messages).at(-1);
    expect(note?.body).toBe("Handed to the team. No help-centre article matches this question.");
  });
});
