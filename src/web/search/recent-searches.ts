/**
 * The last five searches in this browser, newest first. Saved when the agent
 * picks a result for a query of 2 or more characters.
 */

const STORAGE_KEY = "es-recent-searches";
const MAX_RECENT = 5;

export function readRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((item): item is string => typeof item === "string").slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

function write(searches: string[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(searches));
  } catch {
    // Blocked storage only means recent searches aren't remembered.
  }
}

export function rememberSearch(query: string): void {
  const search = query.trim();
  if (search.length < 2) {
    return;
  }
  const others = readRecentSearches().filter((item) => item.toLowerCase() !== search.toLowerCase());
  write([search, ...others].slice(0, MAX_RECENT));
}

export function clearRecentSearches(): void {
  write([]);
}
