import { useEffect } from "react";
import { useUnreadByWorkspace } from "../api/queries";
import { isInNativeApp, setAppUnreadCount } from "../lib/native-app";

/**
 * Keeps the number on the desktop or mobile app's icon: unread tickets that are the agent's
 * or nobody's, in every workspace they belong to. Clears it on sign-out.
 */
export function AppBadge() {
  // A browser has no icon to put a number on, so there it never asks.
  const unreadByWorkspace = useUnreadByWorkspace({ enabled: isInNativeApp });
  let unreadCount = 0;
  for (const workspace of unreadByWorkspace.data ?? []) {
    unreadCount += workspace.unread;
  }

  useEffect(() => {
    setAppUnreadCount(unreadCount);
  }, [unreadCount]);

  useEffect(() => {
    return () => setAppUnreadCount(0);
  }, []);

  return null;
}
