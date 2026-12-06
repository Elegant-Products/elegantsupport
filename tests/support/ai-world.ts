import { env } from "cloudflare:workers";
import { vi } from "vitest";
import { DEFAULT_AI_DAILY_CALL_LIMIT } from "../../src/shared/ai";
import type { AiSettingsInput, Id } from "../../src/shared/types";
import { saveAiSettings, type StoredAiSettings } from "../../src/worker/domain/ai-settings";
import { writeSettingsDocument } from "../../src/worker/domain/workspace-settings";
import { addKbArticle, addKbCategory } from "./knowledge-base-world";
import { db } from "./world";

/**
 * The AI teammate's tests: its settings, help-centre articles to answer from, and a
 * stand-in for the providers. Every request to OpenAI or Anthropic is answered here;
 * nothing ever reaches a real provider.
 */

export const API_KEY = "sk-test-key-that-must-never-be-logged-1234";

/** The AI teammate on, with Anthropic, a key, and drafting only, unless `changes` say otherwise. */
export async function turnOnAi(workspaceId: Id, changes: Partial<AiSettingsInput> = {}): Promise<void> {
  const input: AiSettingsInput = {
    enabled: true,
    provider: "anthropic",
    model: "claude-opus-5-5",
    mode: "draft_only",
    useKnowledgeBase: true,
    handoffMessage: "Thanks! A teammate will reply soon.",
    dailyCallLimit: DEFAULT_AI_DAILY_CALL_LIMIT,
    apiKey: API_KEY,
    removeApiKey: false,
    ...changes,
  };
  await saveAiSettings(db, env.SETTINGS_ENCRYPTION_KEY, workspaceId, input, new Date());
}

/** On, but with no key saved: what a host's settings could hold, which the settings screen never saves. */
export async function turnOnAiWithoutKey(workspaceId: Id, mode: StoredAiSettings["mode"] = "draft_only"): Promise<void> {
  const settings: StoredAiSettings = {
    enabled: true,
    provider: "anthropic",
    keyHint: null,
    model: "claude-opus-5-5",
    mode,
    useKnowledgeBase: true,
    handoffMessage: "Thanks! A teammate will reply soon.",
    dailyCallLimit: DEFAULT_AI_DAILY_CALL_LIMIT,
    encryptedApiKey: null,
  };
  await writeSettingsDocument(db, workspaceId, "ai", settings, new Date());
}

/** A published article in a (public) collection, about the checkout button. */
export async function addCheckoutArticle(workspaceId: Id): Promise<{ id: Id; slug: string }> {
  const category = await addKbCategory(workspaceId);
  return addKbArticle(workspaceId, category.id, {
    title: "Checkout button greyed out",
    body: "When the checkout button stays greyed out after an update, clear your site cache and your CDN cache, then reload the checkout page.",
  });
}

// ---------- The providers ----------

export interface ProviderCall {
  url: string;
  headers: Headers;
  body: Record<string, unknown>;
}

/** What the stand-in provider answers: a reply's text, an HTTP status, or no answer at all. */
export type ProviderAnswer = { text: string; cutOff?: boolean } | { status: number } | "unreachable";

function anthropicReply(text: string, cutOff: boolean): Response {
  return Response.json({
    id: "msg_test",
    type: "message",
    role: "assistant",
    content: [{ type: "text", text }],
    stop_reason: cutOff ? "max_tokens" : "end_turn",
    usage: { input_tokens: 321, output_tokens: 45 },
  });
}

function openAiReply(text: string, cutOff: boolean): Response {
  return Response.json({
    object: "response",
    status: cutOff ? "incomplete" : "completed",
    output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text }] }],
    usage: { input_tokens: 328, output_tokens: 52, total_tokens: 380 },
  });
}

function errorReply(url: string, status: number): Response {
  if (url.includes("anthropic")) {
    return Response.json({ type: "error", error: { type: "authentication_error", message: `invalid x-api-key ${API_KEY}` } }, { status });
  }
  return Response.json({ error: { type: "invalid_request_error", code: "invalid_api_key", message: `Incorrect API key provided: ${API_KEY}` } }, { status });
}

/** Answers every provider request with `answer` and returns the requests, as the providers received them. */
export function stubProvider(answer: ProviderAnswer): ProviderCall[] {
  const calls: ProviderCall[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    calls.push({ url: request.url, headers: request.headers, body: (await request.json()) as Record<string, unknown> });
    if (answer === "unreachable") {
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    }
    if ("status" in answer) {
      return errorReply(request.url, answer.status);
    }
    if (request.url.includes("anthropic")) {
      return anthropicReply(answer.text, answer.cutOff ?? false);
    }
    return openAiReply(answer.text, answer.cutOff ?? false);
  });
  return calls;
}

/** The model's JSON answer, as the answer prompt asks for it. */
export function modelAnswer(answer: string, articleIds: Id[], confidence: "high" | "medium" | "low"): ProviderAnswer {
  return { text: JSON.stringify({ answer, articleIds, confidence }) };
}

/** The text of the prompt a call sent, whichever provider it went to. */
export function promptOf(call: ProviderCall): string {
  const messages = call.body.messages as { content: string }[] | undefined;
  if (messages) {
    return messages[0].content;
  }
  return call.body.input as string;
}
