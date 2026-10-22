import type { AiCompletion, AiModel, AiRequest } from "./model";
import { postToProvider } from "./provider-http";

/**
 * Anthropic's Messages API (POST /v1/messages, anthropic-version 2023-06-01), with
 * plain fetch: the official SDK isn't needed for one request shape. No thinking or
 * effort settings are sent, so any model the workspace names takes the same request.
 */

const ENDPOINT = "https://api.anthropic.com/v1/messages";
const API_VERSION = "2023-06-01";

interface MessagesResponse {
  content: { type: string; text?: string }[];
  /** "end_turn" when the answer is complete; "max_tokens" or "refusal" when it isn't. */
  stop_reason: string | null;
  usage: { input_tokens: number; output_tokens: number };
}

function textOf(response: MessagesResponse): string {
  let text = "";
  for (const block of response.content) {
    if (block.type === "text" && block.text) {
      text += block.text;
    }
  }
  return text.trim();
}

export function anthropicModel(apiKey: string, model: string): AiModel {
  return {
    provider: "anthropic",
    model,
    async complete(request: AiRequest): Promise<AiCompletion> {
      const body = {
        model,
        max_tokens: request.maxOutputTokens,
        system: request.instructions,
        messages: [{ role: "user", content: request.prompt }],
      };
      const headers = { "x-api-key": apiKey, "anthropic-version": API_VERSION };
      const response = (await postToProvider("anthropic", ENDPOINT, headers, body, request.timeoutMs)) as MessagesResponse;
      return {
        text: textOf(response),
        finished: response.stop_reason === "end_turn",
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
      };
    },
  };
}
