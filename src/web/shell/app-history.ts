import { useEffect, useSyncExternalStore } from "react";
import { NavigationType, useLocation, useNavigate, useNavigationType } from "react-router";

/**
 * The app's own history: the pages visited inside the app in this tab, for
 * the top bar's Back button. It lives in memory only, so a reload or a deep
 * link starts it again with just the current page and Back starts disabled,
 * even when the browser has older entries from before.
 *
 * How it works with react-router and the browser:
 * - Back calls navigate(-1), which is the browser's own back. The app's Back
 *   and the browser's Back are the same step, so the two never disagree, and
 *   going back adds no entry.
 * - Every browser history entry has a react-router location key. The list
 *   holds the keys of the pages visited, oldest first, and follows each
 *   navigation by its type:
 *   - PUSH (a link, or navigate()) adds the new page.
 *   - REPLACE (a redirect, like /inbox to /inbox/unassigned) swaps the newest
 *     page for the new one, so a redirect never becomes a step.
 *   - POP (Back, or the browser's back and forward buttons) to a page the list
 *     has means the browser went back to it, so the pages after it go. A POP
 *     to a page it doesn't have (the browser went forward) adds it like a PUSH.
 * - Only the newest HISTORY_LIMIT pages are kept. Back goes no further.
 */

export const HISTORY_LIMIT = 50;

let visited: string[] = [];
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function canGoBack(): boolean {
  return visited.length > 1;
}

function add(key: string): void {
  visited = [...visited, key].slice(-HISTORY_LIMIT);
}

function replaceNewest(key: string): void {
  visited = [...visited.slice(0, -1), key];
}

function goBackTo(key: string): void {
  visited = visited.slice(0, visited.indexOf(key) + 1);
}

function record(key: string, type: NavigationType): void {
  const newest = visited[visited.length - 1];
  if (newest === key) {
    return;
  }
  if (type === NavigationType.Replace && visited.length > 0) {
    replaceNewest(key);
  } else if (type === NavigationType.Pop && visited.includes(key)) {
    goBackTo(key);
  } else {
    add(key);
  }
  notify();
}

/** Keeps the list in step with every page change. Mount once, in the app frame. */
export function useRecordAppHistory(): void {
  const location = useLocation();
  const type = useNavigationType();

  useEffect(() => {
    record(location.key, type);
  }, [location.key, type]);
}

/** Whether there is a page to go back to, and the way back. */
export function useAppBack() {
  const navigate = useNavigate();
  const enabled = useSyncExternalStore(subscribe, canGoBack);

  function goBack() {
    if (canGoBack()) {
      navigate(-1);
    }
  }

  return { canGoBack: enabled, goBack };
}
