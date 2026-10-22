import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WidgetAiAnswer } from "../src/shared/types";
import { aiUsage } from "../src/worker/db/schema";
import { addCheckoutArticle, modelAnswer, promptOf, stubProvider, turnOnAi } from "./support/ai-world";
import { addWidget, callWidget } from "./support/widget-world";
import { addWorkspace, callApi, db } from "./support/world";

afterEach(() => {
  vi.restoreAllMocks();
});

const QUESTION = "Why is my checkout button greyed out?";

/** A workspace with the AI teammate on, the widget's AI answers on, and an article about the checkout button. */
async function widgetWithAi() {
  const workspaceId = await addWorkspace("Lumen Plugins");
  const embedKey = await addWidget(workspaceId, { aiAnswers: true });
  await turnOnAi(workspaceId);
  const article = await addCheckoutArticle(workspaceId);
  return { workspaceId, embedKey, article };
}

function ask(embedKey: string, question: string, origin?: string, ip?: string): Promise<Response> {
  return callWidget("/widget/answers", "POST", { embedKey, question }, { origin, ip });
}

async function answerOf(response: Response): Promise<WidgetAiAnswer> {
  expect(response.status).toBe(200);
  return (await response.json()) as WidgetAiAnswer;
}

describe("the widget's AI answer", () => {
  it("answers from the help centre's articles and cites them, with their addresses", async () => {
    const { workspaceId, embedKey, article } = await widgetWithAi();
    const calls = stubProvider(modelAnswer("Clear your site cache and CDN cache, then reload checkout.", [article.id], "high"));

    const answer = await answerOf(await ask(embedKey, QUESTION));
    expect(answer).toEqual({
      answer: "Clear your site cache and CDN cache, then reload checkout.",
      sources: [{ id: article.id, title: "Checkout button greyed out", url: `https://helpdesk.example.com/help/articles/${article.slug}` }],
    });
    expect(promptOf(calls[0])).toContain(QUESTION);
    const usage = await db.select().from(aiUsage).where(eq(aiUsage.workspaceId, workspaceId));
    expect(usage[0]).toMatchObject({ feature: "widget_answer", provider: "anthropic" });
  });

  it("says it doesn't know, without calling the model, when no article matches", async () => {
    const { embedKey } = await widgetWithAi();
    const calls = stubProvider(modelAnswer("Made up.", [], "high"));
    expect(await answerOf(await ask(embedKey, "Do you sell gift cards for the summer festival?"))).toEqual({ answer: null, sources: [] });
    expect(calls).toHaveLength(0);
  });

  it("says it doesn't know when the model isn't highly confident, or names an article it wasn't given", async () => {
    const { embedKey, article } = await widgetWithAi();
    stubProvider(modelAnswer("Possibly the cache.", [article.id], "medium"));
    expect(await answerOf(await ask(embedKey, QUESTION))).toEqual({ answer: null, sources: [] });

    vi.restoreAllMocks();
    stubProvider(modelAnswer("Clear the cache.", ["ka_invented"], "high"));
    expect(await answerOf(await ask(embedKey, QUESTION))).toEqual({ answer: null, sources: [] });

    vi.restoreAllMocks();
    stubProvider({ text: "Clear the cache, probably." });
    expect(await answerOf(await ask(embedKey, QUESTION))).toEqual({ answer: null, sources: [] });
  });

  it("says it doesn't know when the provider fails: the customer can still write to the team", async () => {
    const { embedKey } = await widgetWithAi();
    vi.spyOn(console, "error").mockImplementation(() => {});
    stubProvider({ status: 401 });
    expect(await answerOf(await ask(embedKey, QUESTION))).toEqual({ answer: null, sources: [] });
  });

  it("is refused while the AI teammate or the widget's AI answers are off", async () => {
    const workspaceId = await addWorkspace();
    const embedKey = await addWidget(workspaceId, { aiAnswers: true });
    await addCheckoutArticle(workspaceId);
    const calls = stubProvider(modelAnswer("x", [], "high"));
    expect((await ask(embedKey, QUESTION)).status).toBe(409);

    const answersOffWorkspace = await addWorkspace();
    const answersOffKey = await addWidget(answersOffWorkspace, { aiAnswers: false });
    await turnOnAi(answersOffWorkspace);
    await addCheckoutArticle(answersOffWorkspace);
    expect((await ask(answersOffKey, QUESTION)).status).toBe(409);
    expect(calls).toHaveLength(0);
  });

  it("only answers on the workspace's allowed websites", async () => {
    const { embedKey } = await widgetWithAi();
    const calls = stubProvider(modelAnswer("x", [], "high"));
    const response = await ask(embedKey, QUESTION, "https://copycat.example.net");
    expect(response.status).toBe(403);
    expect(calls).toHaveLength(0);
  });

  it("needs a known embed key and a question", async () => {
    const { embedKey } = await widgetWithAi();
    expect((await ask("wk_unknown", QUESTION)).status).toBe(404);
    expect((await ask(embedKey, "   ")).status).toBe(422);
  });

  it("limits questions per IP address", async () => {
    const { embedKey } = await widgetWithAi();
    stubProvider(modelAnswer("", [], "low"));
    const statuses: number[] = [];
    for (let index = 0; index < 12; index += 1) {
      statuses.push((await ask(embedKey, "gift cards", undefined, "203.0.113.9")).status);
    }
    expect(statuses[0]).toBe(200);
    expect(statuses.at(-1)).toBe(429);
  });

  it("can be called from the customer's site (CORS)", async () => {
    const response = await callApi("/widget/answers", {
      method: "OPTIONS",
      headers: { Origin: "https://lumenplugins.com", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type" },
    });
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://lumenplugins.com");
  });
});

describe("workspace isolation", () => {
  it("answers only from the embed key's own workspace", async () => {
    const theirs = await widgetWithAi();
    const workspaceId = await addWorkspace();
    const embedKey = await addWidget(workspaceId, { aiAnswers: true });
    await turnOnAi(workspaceId);
    const calls = stubProvider(modelAnswer("Clear the cache.", [theirs.article.id], "high"));

    expect(await answerOf(await ask(embedKey, QUESTION))).toEqual({ answer: null, sources: [] });
    expect(calls).toHaveLength(0);
  });
});
