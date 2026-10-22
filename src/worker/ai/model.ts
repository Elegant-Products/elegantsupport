/**
 * What the AI teammate's features ask of a model, whichever provider runs it: the
 * workspace's own key with OpenAI or Anthropic (provider-openai.ts, provider-anthropic.ts),
 * or a host's managed provider plugged in through setAiModelSource in extensions.ts.
 */

export interface AiRequest {
  /** The standing instructions: who the AI teammate is and the rules it keeps. */
  instructions: string;
  /** This one task, with the conversation or question and the articles. */
  prompt: string;
  /** The most the answer (and any reasoning the model does first) may use. */
  maxOutputTokens: number;
  /** How long to wait for the provider before giving up. */
  timeoutMs: number;
}

export interface AiCompletion {
  text: string;
  /** The model finished its answer: it wasn't cut off at maxOutputTokens, and didn't refuse. */
  finished: boolean;
  inputTokens: number;
  outputTokens: number;
}

export interface AiModel {
  /** Who runs it, for the usage log: "openai", "anthropic", or a host's own name. */
  provider: string;
  /** The model's id at that provider, for the usage log. */
  model: string;
  complete(request: AiRequest): Promise<AiCompletion>;
}
