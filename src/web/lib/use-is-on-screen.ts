import { useSyncExternalStore } from "react";
import { desktopApp } from "./native-app";

/**
 * Whether the person can see the dashboard: its tab is showing, and the window isn't
 * minimised or closed. The desktop app keeps running while its window is hidden, and the
 * page still counts as visible there, so in that app the window must also have the focus.
 */
function isOnScreen(): boolean {
  if (desktopApp !== null && !document.hasFocus()) {
    return false;
  }
  return document.visibilityState === "visible";
}

function subscribe(onChange: () => void): () => void {
  document.addEventListener("visibilitychange", onChange);
  window.addEventListener("focus", onChange);
  window.addEventListener("blur", onChange);
  return () => {
    document.removeEventListener("visibilitychange", onChange);
    window.removeEventListener("focus", onChange);
    window.removeEventListener("blur", onChange);
  };
}

export function useIsOnScreen(): boolean {
  return useSyncExternalStore(subscribe, isOnScreen);
}
