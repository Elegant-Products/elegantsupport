/**
 * A request the server refuses, with the sentence the dashboard shows as-is. Domain
 * modules throw it; index.ts answers it as { message } with its status, which the
 * web's ApiError(message, status) reads. Anything else thrown is our own fault and
 * becomes a 500.
 *
 * Messages are English for now, written like the mock's (src/web/api/mock): what
 * happened and what to do.
 */
export class RequestError extends Error {
  constructor(
    readonly status: 400 | 401 | 402 | 403 | 404 | 409 | 410 | 413 | 415 | 422 | 424 | 429 | 501 | 502 | 503,
    message: string,
  ) {
    super(message);
    this.name = "RequestError";
  }
}

/** The mock's wording for a record that isn't there, or is in another workspace. */
export function notFound(what: string): RequestError {
  return new RequestError(404, `This ${what} doesn't exist or was deleted.`);
}

/** A rate limit said no: "That's a lot of messages at once. Wait a minute and try again." */
export function tooManyAtOnce(things: string): RequestError {
  return new RequestError(429, `That's a lot of ${things} at once. Wait a minute and try again.`);
}

export function forbidden(): RequestError {
  return new RequestError(403, "Your role doesn't allow this. Ask an admin if you need it.");
}
