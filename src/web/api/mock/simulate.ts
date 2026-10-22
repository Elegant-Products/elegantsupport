import { ApiError } from "../client";

/**
 * Makes the mocks behave like a server: every call waits a little, like a
 * network request, and the calls named in ?fail= fail, so anyone can see a
 * screen's loading and error states. ?fail=listTickets,getCustomer fails
 * those calls until the tab is closed; ?fail= with nothing after it clears
 * the list. The open app's mock and the cloud mock both answer through respond().
 */

const STORAGE_KEY = "es-mock-fail";

function readFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.has("fail") ? (params.get("fail") ?? "") : null;
}

function readFromSession(): string {
  try {
    return sessionStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function saveToSession(value: string): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, value);
  } catch {
    // Private windows can block storage; the URL still works for this page load.
  }
}

function failingMethods(): Set<string> {
  const fromUrl = readFromUrl();
  if (fromUrl !== null) {
    saveToSession(fromUrl);
  }
  const raw = fromUrl ?? readFromSession();
  const names = raw
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "");
  return new Set(names);
}

function wait(): Promise<void> {
  const ms = 250 + Math.random() * 450;
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** True when ?fail=… names this method. */
export function isFailing(method: string): boolean {
  return failingMethods().has(method);
}

/** Waits like a network call, then fails if the method is in ?fail=… */
export async function respond<T>(method: string, produce: () => T): Promise<T> {
  await wait();
  if (isFailing(method)) {
    throw new ApiError("We couldn't reach the server. Check your connection and try again.", 503);
  }
  // Copy so screens never mutate the store by accident.
  return structuredClone(produce());
}
