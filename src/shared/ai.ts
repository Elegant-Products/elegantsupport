import type { AiProvider } from "./types";

/**
 * The model each provider starts with: the one its own docs recommend starting
 * with (Anthropic's models overview, OpenAI's models page, both read 2026-12-07).
 * The settings screen fills it in when the provider is picked; the workspace can type another.
 */
export const DEFAULT_AI_MODELS: Record<AiProvider, string> = {
  anthropic: "claude-opus-5-5",
  openai: "gpt-6.2-astra",
};

/**
 * How many times a day the AI teammate may call the workspace's model, counted over the
 * last 24 hours. Every call costs the workspace on its own provider account, so a flood of
 * widget questions or new conversations stops here. Admins change it in Settings → AI teammate.
 */
export const DEFAULT_AI_DAILY_CALL_LIMIT = 200;
export const AI_DAILY_CALL_LIMIT_MAX = 100_000;
