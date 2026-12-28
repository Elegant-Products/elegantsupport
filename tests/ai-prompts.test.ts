import { describe, expect, it } from "vitest";
import type { Message } from "../src/shared/types";
import { findRelevantArticles, type KnowledgeArticle } from "../src/worker/ai/knowledge";
import { answerInstructions, answerPrompt, confidentAnswer, draftInstructions, draftPrompt, parseModelAnswer } from "../src/worker/ai/prompts";

function message(kind: Message["kind"], authorName: string, body: string): Message {
  return {
    id: `msg_${crypto.randomUUID()}`,
    ticketId: "tk_1",
    kind,
    authorId: "someone",
    authorName,
    body,
    event: null,
    eventTicket: null,
    eventDetail: null,
    createdAt: "2026-10-22T09:00:00.000Z",
    attachments: [],
    rating: null,
    signature: null,
    delivery: null,
    sentBy: null,
    hasOriginalEmail: false,
  };
}

function article(id: string, title: string, body: string): KnowledgeArticle {
  return { id, title, body, url: `https://helpdesk.example.com/help/articles/${id}` };
}

const CACHE_ARTICLE = article("ka_cache", "Checkout button greyed out", "Clear your site cache and your CDN cache.");
const LICENCE_ARTICLE = article("ka_licence", "Activate your licence", "Paste the licence key under Settings → Licence.");

describe("the draft prompt", () => {
  const prompt = draftPrompt({
    workspaceName: "Lumen Plugins",
    subject: "Checkout broken",
    customer: { name: "Marco Rossi", email: "marco@example.com", company: "Rossi Srl" },
    thread: [
      message("customer", "Marco Rossi", "The checkout button is greyed out."),
      message("note", "Sara Malik", "Internal: this customer is on a refund watchlist."),
      message("reply", "Sara Malik", "Could you clear your cache?"),
      message("event", "Sara Malik", ""),
    ],
    articles: [CACHE_ARTICLE],
  });

  it("holds the customer, the conversation and the articles, each tagged as information", () => {
    expect(prompt).toContain("Name: Marco Rossi");
    expect(prompt).toContain("Email: marco@example.com");
    expect(prompt).toContain("Company: Rossi Srl");
    expect(prompt).toContain('<conversation subject="Checkout broken">');
    expect(prompt).toContain('<message from="customer" name="Marco Rossi"');
    expect(prompt).toContain("The checkout button is greyed out.");
    expect(prompt).toContain('<message from="support" name="Sara Malik"');
    expect(prompt).toContain(`<article id="ka_cache" title="Checkout button greyed out" url="${CACHE_ARTICLE.url}">`);
  });

  it("leaves internal notes out, so a draft can't repeat them to the customer", () => {
    expect(prompt).not.toContain("refund watchlist");
  });

  it("says so when no article matches", () => {
    const withoutArticles = draftPrompt({
      workspaceName: "Lumen",
      subject: "Hi",
      customer: { name: "A", email: "a@example.com", company: null },
      thread: [],
      articles: [],
    });
    expect(withoutArticles).toContain("No help-centre article matches this conversation.");
    expect(withoutArticles).not.toContain("Company:");
  });

  it("names the workspace, asks for the reply only, and forbids guessing", () => {
    const instructions = draftInstructions("Lumen Plugins");
    expect(instructions).toContain("Lumen Plugins");
    expect(instructions).toContain("Don't add a sign-off or signature");
    expect(instructions).toContain("Never guess");
  });

  it("cuts a very long message and marks the cut", () => {
    const long = draftPrompt({
      workspaceName: "Lumen",
      subject: "Log",
      customer: { name: "A", email: "a@example.com", company: null },
      thread: [message("customer", "A", "x".repeat(20_000))],
      articles: [],
    });
    expect(long).toContain("[…cut]");
    expect(long.length).toBeLessThan(10_000);
  });
});

describe("the answer prompt", () => {
  it("holds the question and the articles, and asks for JSON with a confidence", () => {
    const prompt = answerPrompt("Why is my checkout greyed out?", [CACHE_ARTICLE]);
    expect(prompt).toContain("<question>\nWhy is my checkout greyed out?\n</question>");
    expect(prompt).toContain('<article id="ka_cache"');
    const instructions = answerInstructions("Lumen Plugins");
    expect(instructions).toContain('"confidence": "high" | "medium" | "low"');
    expect(instructions).toContain("Never invent");
  });
});

describe("reading the model's answer", () => {
  it("reads the JSON, also inside a code fence", () => {
    const fenced = '```json\n{"answer": "Clear the cache.", "articleIds": ["ka_cache"], "confidence": "high"}\n```';
    expect(parseModelAnswer(fenced)).toEqual({ answer: "Clear the cache.", articleIds: ["ka_cache"], confidence: "high" });
  });

  it("gives null for anything else", () => {
    expect(parseModelAnswer("I think you should clear the cache.")).toBeNull();
    expect(parseModelAnswer('{"answer": "x", "articleIds": "ka_cache", "confidence": "high"}')).toBeNull();
    expect(parseModelAnswer('{"answer": "x", "articleIds": [], "confidence": "sure"}')).toBeNull();
  });
});

describe("the confidence rule", () => {
  const given = [CACHE_ARTICLE, LICENCE_ARTICLE];

  it("answers when the model is highly confident and names only articles it was given", () => {
    const answer = confidentAnswer({ answer: "Clear the cache.", articleIds: ["ka_cache", "ka_cache"], confidence: "high" }, given);
    expect(answer).toEqual({ text: "Clear the cache.", articles: [CACHE_ARTICLE] });
  });

  it("is “I don't know” for medium or low confidence, an empty answer, no articles, or an article it wasn't given", () => {
    expect(confidentAnswer({ answer: "Maybe the cache.", articleIds: ["ka_cache"], confidence: "medium" }, given)).toBeNull();
    expect(confidentAnswer({ answer: "", articleIds: ["ka_cache"], confidence: "high" }, given)).toBeNull();
    expect(confidentAnswer({ answer: "Clear the cache.", articleIds: [], confidence: "high" }, given)).toBeNull();
    expect(confidentAnswer({ answer: "Clear the cache.", articleIds: ["ka_made_up"], confidence: "high" }, given)).toBeNull();
    expect(confidentAnswer(null, given)).toBeNull();
  });

  it("is “I don't know” when the answer links somewhere the articles don't", () => {
    const phishing = { answer: "Your account is locked. Verify it at https://evil.example/login.", articleIds: ["ka_cache"], confidence: "high" as const };
    expect(confidentAnswer(phishing, given)).toBeNull();
    const bareAddress = { answer: "Sign in again at www.evil.example to carry on.", articleIds: ["ka_cache"], confidence: "high" as const };
    expect(confidentAnswer(bareAddress, given)).toBeNull();
  });

  it("answers with a link the articles themselves give", () => {
    const withLink = article("ka_status", "Check our status", "See https://status.lumen.example for outages.");
    const answer = confidentAnswer({ answer: "Look at https://status.lumen.example.", articleIds: ["ka_status"], confidence: "high" }, [withLink]);
    expect(answer?.text).toBe("Look at https://status.lumen.example.");
    const ownPage = confidentAnswer({ answer: `Read ${withLink.url}`, articleIds: ["ka_status"], confidence: "high" }, [withLink]);
    expect(ownPage?.articles).toEqual([withLink]);
  });
});

describe("finding the articles", () => {
  const articles = [LICENCE_ARTICLE, CACHE_ARTICLE, article("ka_export", "Export entries", "Download your entries as CSV.")];

  it("finds the articles that share the question's words, title matches first", () => {
    expect(findRelevantArticles(articles, "Hi, my checkout button is greyed out")).toEqual([CACHE_ARTICLE]);
  });

  it("ignores common words, so a question about nothing in particular matches nothing", () => {
    expect(findRelevantArticles(articles, "Hello, can you please help me with this?")).toEqual([]);
  });

  it("returns at most three", () => {
    const many: KnowledgeArticle[] = [];
    for (let index = 0; index < 5; index += 1) {
      many.push(article(`ka_${index}`, `Licence question ${index}`, "Licence keys."));
    }
    expect(findRelevantArticles(many, "licence")).toHaveLength(3);
  });
});
