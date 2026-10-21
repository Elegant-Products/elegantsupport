/**
 * Lets anyone see a screen's error state in the dummy frontend.
 * Add ?fail=listTickets,getCustomer to the URL and those mock calls fail
 * until the tab is closed. ?fail= with nothing after it clears the list.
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

export function failingMethods(): Set<string> {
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
