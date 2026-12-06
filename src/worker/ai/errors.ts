import { RequestError } from "../lib/errors";

/**
 * Why a call to the AI teammate's model failed. Each kind has the sentence an
 * agent sees, written like the rest of the API's errors: what happened and what
 * to do. Nothing here ever holds the API key or the provider's own error text,
 * which can echo part of the key.
 */

export type AiFailure =
  | "noKey"
  | "keyRefused"
  | "requestRefused"
  | "busy"
  | "unavailable"
  | "unusableAnswer"
  | "dailyLimitReached"
  | "hostLimitReached";

const MESSAGES: Record<AiFailure, string> = {
  noKey: "The AI teammate has no API key. Add your API key in Settings → AI teammate.",
  keyRefused: "Your AI provider didn't accept the API key. Add a working key in Settings → AI teammate.",
  requestRefused: "Your AI provider refused the request. Check the model name in Settings → AI teammate.",
  busy: "Your AI provider is limiting requests, or the account is out of credit. Try again in a moment, or check your plan with the provider.",
  unavailable: "Your AI provider didn't answer in time. Try again in a moment.",
  unusableAnswer: "The AI teammate couldn't write an answer this time. Try again.",
  dailyLimitReached: "The AI teammate has reached its daily limit of calls. Raise the limit in Settings → AI teammate, or try again later.",
  hostLimitReached: "The AI teammate has used all the AI this workspace's plan allows for now. Add your own API key in Settings → AI teammate, or try again later.",
};

/**
 * `message` replaces the failure's own sentence, for a host that knows better what to
 * do next, like where its plan's AI limit is raised ("hostLimitReached").
 */
export class AiError extends Error {
  constructor(
    readonly failure: AiFailure,
    message: string = MESSAGES[failure],
  ) {
    super(message);
    this.name = "AiError";
  }
}

/** The answer an agent gets for a failed call: their settings for key and model problems, the provider for the rest. */
export function toRequestError(error: AiError): RequestError {
  if (error.failure === "noKey" || error.failure === "keyRefused" || error.failure === "requestRefused") {
    return new RequestError(422, error.message);
  }
  if (error.failure === "busy" || error.failure === "dailyLimitReached" || error.failure === "hostLimitReached") {
    return new RequestError(429, error.message);
  }
  return new RequestError(502, error.message);
}
