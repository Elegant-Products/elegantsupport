import { useEffect } from "react";
import { useNotifications } from "../api/queries";
import { setAppUnreadCount } from "../lib/native-app";
import { countUnreadGroups, groupNotifications } from "../notifications/group-notifications";

/** Keeps the number on the desktop or mobile app's icon the same as the bell's, and clears it on sign-out. */
export function AppBadge() {
  const notifications = useNotifications();
  const unreadCount = countUnreadGroups(groupNotifications(notifications.data ?? []));

  useEffect(() => {
    setAppUnreadCount(unreadCount);
  }, [unreadCount]);

  useEffect(() => {
    return () => setAppUnreadCount(0);
  }, []);

  return null;
}
