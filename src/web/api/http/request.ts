import { ApiError, NETWORK_ERROR_STATUS } from "../client";
import i18n from "../../i18n";

/**
 * Every call to the Worker goes through here: one base URL, the session cookie sent
 * with each request, and every failure turned into an ApiError. The Worker's own
 * { message } sentence is kept for the 4xx errors that tell the user what to fix;
 * every other failure gets a sentence from the app's strings.
 */

const API_BASE = "/api";
const SIGN_IN_PATH = "/sign-in";

type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

interface ErrorBody {
  message?: string;
}

const TOO_LARGE = 413;
const TOO_MANY_REQUESTS = 429;
const FIRST_SERVER_ERROR = 500;

/**
 * Whether the Worker's own sentence is worth showing. A 4xx from the Worker says what to
 * fix ("already on your team"). 413 and 429 can come from the platform in front of it
 * with no sentence of ours, and a 5xx is never something the user can fix.
 */
function isWorkerSentenceForUser(status: number): boolean {
  return status < FIRST_SERVER_ERROR && status !== TOO_LARGE && status !== TOO_MANY_REQUESTS;
}

/** What to tell the user, in the app's language, when the Worker sent no sentence worth showing. */
function ownSentenceFor(status: number): string {
  if (status === TOO_LARGE) {
    return i18n.t("errors.tooLarge");
  }
  if (status === TOO_MANY_REQUESTS) {
    return i18n.t("errors.tooManyRequests");
  }
  if (status >= FIRST_SERVER_ERROR) {
    return i18n.t("errors.server");
  }
  return i18n.t("errors.notAccepted");
}

/** The ApiError for a failed answer, from its status and its JSON body (null when it had none). */
export function apiErrorFor(status: number, body: ErrorBody | null): ApiError {
  const workerSentence = body?.message;
  if (workerSentence && isWorkerSentenceForUser(status)) {
    return new ApiError(workerSentence, status);
  }
  return new ApiError(ownSentenceFor(status), status);
}

/** The ApiError for a call that got no answer at all. */
export function networkError(message: string): ApiError {
  return new ApiError(message, NETWORK_ERROR_STATUS);
}

export async function errorFrom(response: Response): Promise<ApiError> {
  let body: ErrorBody | null = null;
  try {
    body = (await response.json()) as ErrorBody;
  } catch {
    // Not JSON: a proxy or the platform answered. The status still says what kind of failure it was.
  }
  return apiErrorFor(response.status, body);
}

/**
 * A signed-out session (expired, or signed out in another tab) goes back to the
 * sign-in page, which returns to this page afterwards (an app's connect page, say).
 */
function goToSignIn(): void {
  const { pathname, search } = window.location;
  if (pathname !== SIGN_IN_PATH) {
    const next = encodeURIComponent(`${pathname}${search}`);
    window.location.assign(`${SIGN_IN_PATH}?next=${next}`);
  }
}

export async function requestJson<Result>(method: Method, path: string, body?: unknown): Promise<Result> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const init: RequestInit = { method, credentials: "same-origin", headers };
  // A form (an upload) sets its own multipart Content-Type; anything else goes as JSON.
  if (body instanceof FormData) {
    init.body = body;
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, init);
  } catch {
    throw networkError(i18n.t("errors.network"));
  }
  if (!response.ok) {
    if (response.status === 401) {
      goToSignIn();
    }
    throw await errorFrom(response);
  }
  if (response.status === 204) {
    return undefined as Result;
  }
  return (await response.json()) as Result;
}

/** A query string from the values that are set, like "?view=all&search=refund". */
export function queryString(values: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (value !== undefined && value !== "") {
      params.set(name, value);
    }
  }
  const text = params.toString();
  if (text === "") {
    return "";
  }
  return `?${text}`;
}
