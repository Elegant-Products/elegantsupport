import { useEffect, useState } from "react";

/**
 * The browser's permission to show desktop notifications. It is asked for
 * only when the agent turns a Desktop setting on, never on page load.
 */

export type DesktopPermission = "unsupported" | NotificationPermission;

export function readDesktopPermission(): DesktopPermission {
  if (!("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission;
}

/** The permission now, kept current when the agent changes it in the browser's site settings and comes back to the tab. */
export function useDesktopPermission() {
  const [permission, setPermission] = useState<DesktopPermission>(readDesktopPermission);

  useEffect(() => {
    function refresh() {
      setPermission(readDesktopPermission());
    }
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  /** Shows the browser's own prompt when it hasn't been answered yet, and returns the answer. */
  async function request(): Promise<DesktopPermission> {
    const current = readDesktopPermission();
    if (current !== "default") {
      return current;
    }
    const answer = await Notification.requestPermission();
    setPermission(answer);
    return answer;
  }

  return { permission, request };
}
