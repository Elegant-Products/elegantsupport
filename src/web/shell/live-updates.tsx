import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useLiveEvents } from "../api/queries";
import { useToast } from "../components/toast";
import { alertNotification } from "../notifications/alerts";

/** Keeps the inbox current as things happen, says when a new chat arrives or another workspace needs the agent, and plays the sound the agent asked for. */
export function LiveUpdates() {
  const { t } = useTranslation(["inbox", "notifications"]);
  const { showToast } = useToast();
  const navigate = useNavigate();

  useLiveEvents((event) => {
    if (event.type === "notification_created") {
      alertNotification(event.notification, event.delivery);
    }
    if (event.type === "notification_elsewhere") {
      const { notification, delivery, workspaceName } = event;
      const title = t("notifications:elsewhere", { workspace: workspaceName, title: notification.title });
      alertNotification({ ...notification, title }, delivery);
      // The bell lists only this workspace's, so one from another shows here.
      if (delivery.inApp) {
        const openTicket = () => navigate(`/tickets/${notification.ticketId}`);
        showToast(title, "info", { label: t("notifications:open"), onSelect: openTicket });
      }
    }
    if (event.type === "chat_arrived") {
      const openChat = () => navigate(`/inbox/chats/${event.ticketId}`);
      showToast(t("chat.arrived", { name: event.customerName }), "info", { label: t("chat.openChat"), onSelect: openChat });
    }
  });

  return null;
}
