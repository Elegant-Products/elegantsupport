/**
 * A demo switch set from the address bar, like ?fail=listTickets or
 * ?seed=new. The tab remembers it, so it keeps working as the app moves
 * between pages, until the tab is closed. The parameter with nothing after
 * it (?fail=) clears it.
 */

function readFromUrl(param: string): string | null {
  const params = new URLSearchParams(window.location.search);
  if (!params.has(param)) {
    return null;
  }
  return params.get(param) ?? "";
}

function readFromSession(storageKey: string): string {
  try {
    return sessionStorage.getItem(storageKey) ?? "";
  } catch {
    return "";
  }
}

function saveToSession(storageKey: string, value: string): void {
  try {
    sessionStorage.setItem(storageKey, value);
  } catch {
    // Private windows can block storage; the URL still works for this page load.
  }
}

/** The switch's value: from the address bar when it's there (and remembered), otherwise what this tab remembered, or "". */
export function readUrlSwitch(param: string, storageKey: string): string {
  const fromUrl = readFromUrl(param);
  if (fromUrl !== null) {
    saveToSession(storageKey, fromUrl);
    return fromUrl;
  }
  return readFromSession(storageKey);
}
