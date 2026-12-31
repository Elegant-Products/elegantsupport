import { env } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { Id, NotificationChannels, NotificationKind } from "../src/shared/types";
import { agents, jobs, outbox, tickets } from "../src/worker/db/schema";
import { addCustomerMessage } from "../src/worker/domain/customer-messages";
import { NOTIFICATION_EMAIL_JOB } from "../src/worker/domain/notification-emails";
import { notifyAgent } from "../src/worker/hooks/realtime";
import { jobHandlers } from "../src/worker/jobs/handlers";
import { runDueJobs } from "../src/worker/jobs/run-jobs";
import { appOrigin } from "../src/worker/lib/app-url";
import { minutesFrom } from "../src/worker/lib/time";
import { addAgent, addTicket, addWorkspace, callApi, db, jsonRequest, signInAs, type TestAgent } from "./support/world";

async function assignedTicket() {
  const workspaceId = await addWorkspace();
  const me = await addAgent(workspaceId);
  const teammate = await addAgent(workspaceId);
  const ticketId = await addTicket(workspaceId, { assigneeAgentId: me.agentId, subject: "Lifetime licence" });
  return { workspaceId, me, teammate, ticketId };
}

async function setChannels(agent: TestAgent, kind: NotificationKind, channels: NotificationChannels): Promise<void> {
  const row = await db.query.agents.findFirst({ where: eq(agents.id, agent.agentId) });
  if (!row) {
    throw new Error("No such agent");
  }
  const notifications = { ...row.preferences.notifications, kinds: { [kind]: channels } };
  await db
    .update(agents)
    .set({ preferences: { ...row.preferences, notifications } })
    .where(eq(agents.id, agent.agentId));
}

function customerWrites(workspaceId: Id, ticketId: Id, body: string): Promise<Id> {
  return addCustomerMessage(env, db, workspaceId, ticketId, { body, attachmentIds: [], sender: null }, new Date());
}

async function seesTicket(agent: TestAgent, ticketId: Id): Promise<void> {
  const response = await callApi(`/notifications/tickets/${ticketId}/read`, jsonRequest("POST", {}, await signInAs(agent)));
  expect(response.status).toBe(204);
}

function waitingEmails(workspaceId: Id) {
  return db
    .select()
    .from(jobs)
    .where(and(eq(jobs.workspaceId, workspaceId), eq(jobs.kind, NOTIFICATION_EMAIL_JOB), eq(jobs.status, "pending")));
}

async function emailsAfter(minutes: number, agent: TestAgent) {
  await runDueJobs(db, env, jobHandlers, minutesFrom(new Date(), minutes));
  return db.select().from(outbox).where(eq(outbox.toAddress, agent.email));
}

describe("an alert's email", () => {
  it("waits five minutes, then has the customer's whole message", async () => {
    const { workspaceId, me, ticketId } = await assignedTicket();
    await customerWrites(workspaceId, ticketId, "The export works now.\nOne more question:\n\ncan I run it weekly?\n[Marco](https://example.com)");

    expect(await emailsAfter(4, me)).toHaveLength(0);
    const [sent] = await emailsAfter(6, me);
    expect(sent.subject).toBe("Marco Rossi replied");
    expect(sent.textBody).toContain("The export works now.\nOne more question:\n\ncan I run it weekly?\nMarco\n\n#");
    expect(sent.textBody).toContain("Lifetime licence");
    expect(sent.textBody).toContain(`Open ticket: ${appOrigin(env)}/tickets/${ticketId}`);
    expect(sent.htmlBody).toContain(`href="${appOrigin(env)}/tickets/${ticketId}"`);
  });

  it("shows what the customer typed as text, never as HTML", async () => {
    const { workspaceId, me, ticketId } = await assignedTicket();
    await customerWrites(workspaceId, ticketId, 'Is <a href="https://example.com">this</a> yours?');
    const [sent] = await emailsAfter(6, me);
    expect(sent.htmlBody).not.toContain('<a href="https://example.com"');
  });

  it("isn't sent when the agent has seen the ticket since", async () => {
    const { workspaceId, me, ticketId } = await assignedTicket();
    await customerWrites(workspaceId, ticketId, "Any news?");
    await seesTicket(me, ticketId);
    expect(await emailsAfter(6, me)).toHaveLength(0);
  });

  it("is sent when they saw the ticket only before the message, or only a teammate saw it, or it was only loaded", async () => {
    const { workspaceId, me, teammate, ticketId } = await assignedTicket();
    await seesTicket(me, ticketId);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await customerWrites(workspaceId, ticketId, "Any news?");
    await seesTicket(teammate, ticketId);
    expect((await callApi(`/tickets/${ticketId}`, { headers: { Cookie: await signInAs(me) } })).status).toBe(200);
    expect(await emailsAfter(6, me)).toHaveLength(1);
  });

  it("is checked for an agent who turned the bell off too", async () => {
    const { workspaceId, me, ticketId } = await assignedTicket();
    await setChannels(me, "customer_message", { inApp: false, email: true, push: false });
    await customerWrites(workspaceId, ticketId, "Any news?");
    await seesTicket(me, ticketId);
    expect(await emailsAfter(6, me)).toHaveLength(0);
  });

  it("covers every message that came while it waited, leaving out the ones already seen", async () => {
    const { workspaceId, me, ticketId } = await assignedTicket();
    await customerWrites(workspaceId, ticketId, "First question");
    await seesTicket(me, ticketId);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await customerWrites(workspaceId, ticketId, "Second question");
    await customerWrites(workspaceId, ticketId, "Third question");

    expect(await waitingEmails(workspaceId)).toHaveLength(1);
    const sent = await emailsAfter(6, me);
    expect(sent).toHaveLength(1);
    expect(sent[0].textBody).not.toContain("First question");
    expect(sent[0].textBody).toContain("Second question");
    expect(sent[0].textBody).toContain("Third question");
  });

  it("isn't sent about a ticket moved to Trash", async () => {
    const { workspaceId, me, ticketId } = await assignedTicket();
    await customerWrites(workspaceId, ticketId, "Buy cheap watches");
    await db.update(tickets).set({ trashedAt: new Date().toISOString() }).where(eq(tickets.id, ticketId));
    expect(await emailsAfter(6, me)).toHaveLength(0);
  });
});

describe("a new chat's email", () => {
  /** A new chat, with both teammates having turned its email on: it is off by default. */
  async function newChat({ takenByMe = false } = {}) {
    const workspaceId = await addWorkspace();
    const me = await addAgent(workspaceId);
    const teammate = await addAgent(workspaceId);
    const ticketId = await addTicket(workspaceId, { chat: "waiting", assigneeAgentId: takenByMe ? me.agentId : undefined });
    for (const agent of [me, teammate]) {
      await setChannels(agent, "chat_started", { inApp: true, email: true, push: true });
      await notifyAgent(env, db, workspaceId, { agentId: agent.agentId, kind: "chat_started", ticketId, title: "Marco started a chat", body: "Hello" });
    }
    expect(await waitingEmails(workspaceId)).toHaveLength(2);
    return { me, teammate, ticketId };
  }

  it("goes to everyone when nobody opened it", async () => {
    const { me, teammate } = await newChat();
    expect(await emailsAfter(6, me)).toHaveLength(1);
    expect(await emailsAfter(6, teammate)).toHaveLength(1);
  });

  it("goes to nobody once anyone opened it", async () => {
    const { me, teammate, ticketId } = await newChat();
    await seesTicket(teammate, ticketId);
    expect(await emailsAfter(6, me)).toHaveLength(0);
    expect(await emailsAfter(6, teammate)).toHaveLength(0);
  });

  it("goes to nobody once someone took it", async () => {
    const { me, teammate } = await newChat({ takenByMe: true });
    expect(await emailsAfter(6, me)).toHaveLength(0);
    expect(await emailsAfter(6, teammate)).toHaveLength(0);
  });
});
