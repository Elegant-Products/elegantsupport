import type { AiCompletion, AiModel, AiRequest } from "./model";
import { postToProvider } from "./provider-http";

/**
 * OpenAI's Responses API (POST /v1/responses), with plain fetch. `store: false`
 * keeps customers' conversations out of OpenAI's stored responses.
 */

const ENDPOINT = "https://api.openai.com/v1/responses";

interface OutputItem {
  type: string;
  content?: { type: string; text?: string }[];
}

interface ResponsesResponse {
  /** "completed" when the answer is whole; "incomplete" when it hit max_output_tokens. */
  status: string;
  output: OutputItem[];
  usage: { input_tokens: number; output_tokens: number };
}

interface ReadOutput {
  text: string;
  refused: boolean;
}

/** The assistant message's text, and whether the model refused instead. */
function readOutput(response: ResponsesResponse): ReadOutput {
  let text = "";
  let refused = false;
  for (const item of response.output) {
    if (item.type !== "message") {
      continue;
    }
    for (const part of item.content ?? []) {
      if (part.type === "output_text" && part.text) {
        text += part.text;
      }
      if (part.type === "refusal") {
        refused = true;
      }
    }
  }
  return { text: text.trim(), refused };
}

export function openAiModel(apiKey: string, model: string): AiModel {
  return {
    provider: "openai",
    model,
    async complete(request: AiRequest): Promise<AiCompletion> {
      const body = {
        model,
        instructions: request.instructions,
        input: request.prompt,
        max_output_tokens: request.maxOutputTokens,
        store: false,
      };
      const headers = { Authorization: `Bearer ${apiKey}` };
      const response = (await postToProvider("openai", ENDPOINT, headers, body, request.timeoutMs)) as ResponsesResponse;
      const output = readOutput(response);
      return {
        text: output.text,
        finished: response.status === "completed" && !output.refused,
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
      };
    },
  };
}
