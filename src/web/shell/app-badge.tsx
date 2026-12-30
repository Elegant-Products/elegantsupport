import { useEffect } from "react";
import { useUnreadTotal } from "../api/queries";
import { setAppUnreadCount } from "../lib/native-app";

/**
 * Keeps the number on the desktop or mobile app's icon: unread tickets that are the agent's
 * or nobody's, in every workspace they belong to. Clears it on sign-out.
 */
export function AppBadge() {
  const unreadTotal = useUnreadTotal();
  const unreadCount = unreadTotal.data ?? 0;

  useEffect(() => {
    setAppUnreadCount(unreadCount);
  }, [unreadCount]);

  useEffect(() => {
    return () => setAppUnreadCount(0);
  }, []);

  return null;
}
