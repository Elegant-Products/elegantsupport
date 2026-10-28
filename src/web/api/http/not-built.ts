import { ApiError, type ApiClient } from "../client";

/**
 * A call the Worker doesn't answer yet. It fails the way any server error does, so the
 * screen shows its error state and the gap is easy to see. Each one is replaced as
 * its area of the backend is built.
 */
export function notBuilt(method: keyof ApiClient): Promise<never> {
  return Promise.reject(new ApiError(`This part of Elegant Support isn't on the server yet (${method}).`, 501));
}
