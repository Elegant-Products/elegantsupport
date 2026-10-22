import { ApiError } from "../client";

/**
 * Every call to the Worker goes through here: one base URL, the session cookie sent
 * with each request, and the Worker's { message } errors turned into ApiError, which
 * the screens show as-is.
 */

const API_BASE = "/api";
const SIGN_IN_PATH = "/sign-in";

type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

interface ErrorBody {
  message?: string;
}

export async function errorFrom(response: Response): Promise<ApiError> {
  let body: ErrorBody = {};
  try {
    body = (await response.json()) as ErrorBody;
  } catch {
    // Not JSON: a proxy or the platform answered. The status still says what kind of failure it was.
  }
  const message = body.message ?? "Something went wrong on our side. Try again in a moment.";
  return new ApiError(message, response.status);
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
    throw new ApiError("We couldn't reach the server. Check your connection and try again.", 503);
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
