import { AiError, type AiFailure } from "./errors";

/**
 * One JSON request to an AI provider, with a timeout. A failure becomes an AiError
 * and is logged with the provider's status and error type only: never the request's
 * headers (the key) or the provider's message, which can quote part of the key.
 */

function failureFor(status: number): AiFailure {
  if (status === 401 || status === 403) {
    return "keyRefused";
  }
  if (status === 400 || status === 404 || status === 422) {
    return "requestRefused";
  }
  if (status === 429) {
    return "busy";
  }
  return "unavailable";
}

/** The provider's error type, like "authentication_error", from either provider's error body. */
async function errorTypeOf(response: Response): Promise<string | null> {
  try {
    const body = (await response.json()) as { error?: { type?: unknown; code?: unknown } };
    const type = body.error?.type ?? body.error?.code;
    if (typeof type === "string") {
      return type;
    }
    return null;
  } catch {
    return null;
  }
}

export async function postToProvider(provider: string, url: string, headers: Record<string, string>, body: unknown, timeoutMs: number): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.name : "unknown";
    console.error("Elegant Support couldn't reach the AI provider", { provider, reason });
    throw new AiError("unavailable");
  }
  if (!response.ok) {
    console.error("The AI provider refused a request", { provider, status: response.status, type: await errorTypeOf(response) });
    throw new AiError(failureFor(response.status));
  }
  try {
    return await response.json();
  } catch {
    console.error("The AI provider's answer wasn't JSON", { provider });
    throw new AiError("unavailable");
  }
}
