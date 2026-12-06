import { and, eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AiDraft } from "../src/shared/types";
import { AiError } from "../src/worker/ai/errors";
import type { AiModel } from "../src/worker/ai/model";
import { aiUsage, jobs } from "../src/worker/db/schema";
import { getAiModelSource, setAiModelSource, type AiModelSource } from "../src/worker/extensions";
import { jobStatement } from "../src/worker/jobs/run-jobs";
import { addKbArticle, addKbCategory } from "./support/knowledge-base-world";
import { addCheckoutArticle, API_KEY, promptOf, stubProvider, turnOnAi, turnOnAiWithoutKey } from "./support/ai-world";
import { addAgent, addTicket, addWorkspace, callApi, db, jsonRequest, signInAs } from "./support/world";

afterEach(() => {
  vi.restoreAllMocks();
});

async function agentWithTicket() {
  const workspaceId = await addWorkspace("Lumen Plugins");
  const agent = await addAgent(workspaceId);
  const ticketId = await addTicket(workspaceId, { subject: "Checkout button greyed out", body: "Since the update my checkout button is greyed out." });
  return { workspaceId, ticketId, cookie: await signInAs(agent) };
}

function askForDraft(ticketId: string, cookie: string): Promise<Response> {
  return callApi(`/tickets/${ticketId}/ai-draft`, jsonRequest("POST", {}, cookie));
}

describe("drafting a reply with AI", () => {
  it("drafts from the conversation and the matching article through Anthropic's Messages API, and logs the tokens", async () => {
    const { workspaceId, ticketId, cookie } = await agentWithTicket();
    await turnOnAi(workspaceId);
    const article = await addCheckoutArticle(workspaceId);
    const calls = stubProvider({ text: "Hi Marco,\n\nClear your site cache, then try again." });

    const response = await askForDraft(ticketId, cookie);
    expect(response.status).toBe(200);
    expect(((await response.json()) as AiDraft).draft).toBe("Hi Marco,\n\nClear your site cache, then try again.");

    expect(calls).toHaveLength(1);
    const call = calls[0];
    expect(call.url).toBe("https://api.anthropic.com/v1/messages");
    expect(call.headers.get("x-api-key")).toBe(API_KEY);
    expect(call.headers.get("anthropic-version")).toBe("2023-06-01");
    expect(call.body.model).toBe("claude-opus-5-5");
    expect(call.body.system).toContain("Lumen Plugins");
    expect(promptOf(call)).toContain("Since the update my checkout button is greyed out.");
    expect(promptOf(call)).toContain(`<article id="${article.id}"`);
    expect(promptOf(call)).toContain(`https://helpdesk.example.com/help/articles/${article.slug}`);

    const usage = await db.select().from(aiUsage).where(eq(aiUsage.workspaceId, workspaceId));
    expect(usage).toHaveLength(1);
    expect(usage[0]).toMatchObject({
      feature: "draft_reply",
      provider: "anthropic",
      model: "claude-opus-5-5",
      inputTokens: 321,
      outputTokens: 45,
      finished: true,
    });
  });

  it("drafts through OpenAI's Responses API, without storing the conversation there", async () => {
    const { workspaceId, ticketId, cookie } = await agentWithTicket();
    await turnOnAi(workspaceId, { provider: "openai", model: "gpt-6-astra" });
    const calls = stubProvider({ text: "Hi Marco, thanks for the details." });

    const response = await askForDraft(ticketId, cookie);
    expect(((await response.json()) as AiDraft).draft).toBe("Hi Marco, thanks for the details.");
    const call = calls[0];
    expect(call.url).toBe("https://api.openai.com/v1/responses");
    expect(call.headers.get("Authorization")).toBe(`Bearer ${API_KEY}`);
    expect(call.body).toMatchObject({ model: "gpt-6-astra", store: false });
    expect(call.body.instructions).toContain("Lumen Plugins");
    const usage = await db
      .select()
      .from(aiUsage)
      .where(and(eq(aiUsage.workspaceId, workspaceId), eq(aiUsage.provider, "openai")));
    expect(usage[0]).toMatchObject({ feature: "draft_reply", model: "gpt-6-astra", inputTokens: 328, outputTokens: 52 });
  });

  it("leaves articles out with “Answer from the knowledge base” off, and drafts and trashed articles out always", async () => {
    const { workspaceId, ticketId, cookie } = await agentWithTicket();
    const category = await addKbCategory(workspaceId);
    await addKbArticle(workspaceId, category.id, { title: "Checkout button draft notes", status: "draft" });
    await addKbArticle(workspaceId, category.id, { title: "Checkout button old fix", trashed: true });
    await turnOnAi(workspaceId);
    const calls = stubProvider({ text: "Hi Marco." });
    await askForDraft(ticketId, cookie);
    expect(promptOf(calls[0])).toContain("No help-centre article matches this conversation.");

    await addCheckoutArticle(workspaceId);
    await turnOnAi(workspaceId, { useKnowledgeBase: false });
    await askForDraft(ticketId, cookie);
    expect(promptOf(calls[1])).toContain("No help-centre article matches this conversation.");
  });

  it("asks for an API key when none is saved, without calling a provider", async () => {
    const { workspaceId, ticketId, cookie } = await agentWithTicket();
    await turnOnAiWithoutKey(workspaceId);
    const calls = stubProvider({ text: "never" });

    const response = await askForDraft(ticketId, cookie);
    expect(response.status).toBe(422);
    expect(((await response.json()) as { message: string }).message).toContain("Add your API key in Settings → AI teammate.");
    expect(calls).toHaveLength(0);
  });

  it("stops calling the provider once the workspace reaches its daily limit", async () => {
    const { workspaceId, ticketId, cookie } = await agentWithTicket();
    await turnOnAi(workspaceId, { dailyCallLimit: 1 });
    const calls = stubProvider({ text: "Hi Marco,\n\nClear your site cache, then try again." });

    expect((await askForDraft(ticketId, cookie)).status).toBe(200);
    const response = await askForDraft(ticketId, cookie);
    expect(response.status).toBe(429);
    expect(((await response.json()) as { message: string }).message).toContain("daily limit");
    expect(calls).toHaveLength(1);
  });

  it("says the provider refused the key, and never logs the key", async () => {
    const { workspaceId, ticketId, cookie } = await agentWithTicket();
    await turnOnAi(workspaceId);
    stubProvider({ status: 401 });
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await askForDraft(ticketId, cookie);
    expect(response.status).toBe(422);
    expect(((await response.json()) as { message: string }).message).toBe(
      "Your AI provider didn't accept the API key. Add a working key in Settings → AI teammate.",
    );
    expect(logged).toHaveBeenCalled();
    expect(JSON.stringify(logged.mock.calls)).not.toContain(API_KEY);
  });

  it("answers 502 when the provider doesn't answer in time", async () => {
    const { workspaceId, ticketId, cookie } = await agentWithTicket();
    await turnOnAi(workspaceId);
    vi.spyOn(console, "error").mockImplementation(() => {});
    stubProvider("unreachable");
    const response = await askForDraft(ticketId, cookie);
    expect(response.status).toBe(502);
    expect(((await response.json()) as { message: string }).message).toBe("Your AI provider didn't answer in time. Try again in a moment.");
  });

  it("doesn't hand over an answer cut off at the token limit", async () => {
    const { workspaceId, ticketId, cookie } = await agentWithTicket();
    await turnOnAi(workspaceId);
    stubProvider({ text: "Hi Marco, the fix is to", cutOff: true });
    const response = await askForDraft(ticketId, cookie);
    expect(response.status).toBe(502);
    expect(((await response.json()) as { message: string }).message).toBe("The AI teammate couldn't write an answer this time. Try again.");
  });

  it("is refused while the AI teammate is off", async () => {
    const { ticketId, cookie } = await agentWithTicket();
    const calls = stubProvider({ text: "never" });
    const response = await askForDraft(ticketId, cookie);
    expect(response.status).toBe(409);
    expect(calls).toHaveLength(0);
  });

  it("needs a role that can work tickets", async () => {
    const { workspaceId, ticketId } = await agentWithTicket();
    await turnOnAi(workspaceId);
    const writer = await addAgent(workspaceId, { roleId: "writers" });
    const response = await askForDraft(ticketId, await signInAs(writer));
    expect(response.status).toBe(403);
  });
});

describe("workspace isolation", () => {
  it("can't draft for another workspace's ticket, nor use its articles or key", async () => {
    const other = await agentWithTicket();
    await turnOnAi(other.workspaceId);
    const mine = await agentWithTicket();
    await turnOnAi(mine.workspaceId, { apiKey: "sk-my-own-key" });
    const theirArticle = await addCheckoutArticle(other.workspaceId);
    const calls = stubProvider({ text: "Hi Marco." });

    expect((await askForDraft(other.ticketId, mine.cookie)).status).toBe(404);
    expect(calls).toHaveLength(0);

    await askForDraft(mine.ticketId, mine.cookie);
    expect(calls[0].headers.get("x-api-key")).toBe("sk-my-own-key");
    expect(promptOf(calls[0])).not.toContain(theirArticle.id);
    const theirUsage = await db.select().from(aiUsage).where(eq(aiUsage.workspaceId, other.workspaceId));
    expect(theirUsage).toHaveLength(0);
  });
});

describe("a host's own model (extensions.ts → setAiModelSource)", () => {
  const openSource = getAiModelSource();

  afterEach(() => {
    setAiModelSource(openSource);
  });

  const hostModel: AiModel = {
    provider: "host-ai",
    model: "host-model-1",
    complete: async () => ({ text: "Hi Marco,\n\nClear your site cache.", finished: true, inputTokens: 10, outputTokens: 20 }),
  };

  /** A host that answers every workspace with its model and queues a billing job with each usage row. */
  const hostSource: AiModelSource = {
    hostProvidesModel: () => true,
    modelFor: async () => hostModel,
    usageStatements: (database, usage) => [jobStatement(database, usage.workspaceId, "test.bill_usage", { usageId: usage.id }, new Date())],
  };

  it("drafts for a workspace without a key, logs the host's provider, and lands the host's writes with the usage row", async () => {
    setAiModelSource(hostSource);
    const { workspaceId, ticketId, cookie } = await agentWithTicket();
    await turnOnAiWithoutKey(workspaceId);

    const response = await askForDraft(ticketId, cookie);
    expect(response.status).toBe(200);
    const [usage] = await db.select().from(aiUsage).where(eq(aiUsage.workspaceId, workspaceId));
    expect(usage).toMatchObject({ provider: "host-ai", model: "host-model-1", finished: true });
    const billingJobs = await db
      .select()
      .from(jobs)
      .where(and(eq(jobs.workspaceId, workspaceId), eq(jobs.kind, "test.bill_usage")));
    expect(billingJobs.map((job) => job.payload)).toEqual([{ usageId: usage.id }]);
  });

  it("answers 429 with the host's own sentence when the host's limit is reached, without logging a call", async () => {
    setAiModelSource({
      ...hostSource,
      modelFor: async () => {
        throw new AiError("hostLimitReached", "This workspace has used its AI replies. Raise the limit in Billing.");
      },
    });
    const { workspaceId, ticketId, cookie } = await agentWithTicket();
    await turnOnAiWithoutKey(workspaceId);

    const response = await askForDraft(ticketId, cookie);
    expect(response.status).toBe(429);
    expect(((await response.json()) as { message: string }).message).toBe("This workspace has used its AI replies. Raise the limit in Billing.");
    expect(await db.select().from(aiUsage).where(eq(aiUsage.workspaceId, workspaceId))).toHaveLength(0);
  });

  it("lets a workspace turn the AI teammate on without a key", async () => {
    setAiModelSource(hostSource);
    const { workspaceId } = await agentWithTicket();
    const admin = await addAgent(workspaceId, { roleId: "admin" });
    const input = {
      enabled: true,
      provider: "anthropic",
      model: "claude-opus-5-5",
      mode: "draft_only",
      useKnowledgeBase: true,
      handoffMessage: "",
      dailyCallLimit: 200,
      removeApiKey: false,
    };
    const response = await callApi("/settings/ai", jsonRequest("PUT", input, await signInAs(admin)));
    expect(response.status).toBe(200);
  });
});
