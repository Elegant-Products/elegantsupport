import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useLiveEvents } from "../api/queries";
import { useToast } from "../components/toast";
import { alertNotification } from "../notifications/alerts";
import { ticketPath } from "../screens/inbox/links";

/** Keeps the inbox current as things happen, says when a new chat arrives, and plays the sound or shows the desktop notification the agent asked for. */
export function LiveUpdates() {
  const { t } = useTranslation("inbox");
  const { showToast } = useToast();
  const navigate = useNavigate();

  useLiveEvents((event) => {
    if (event.type === "notification_created") {
      alertNotification(event.notification, event.delivery, () => navigate(ticketPath(event.notification.ticketId, "open")));
    }
    if (event.type === "chat_arrived") {
      const openChat = () => navigate(`/inbox/chats/${event.ticketId}`);
      showToast(t("chat.arrived", { name: event.customerName }), "info", { label: t("chat.openChat"), onSelect: openChat });
    }
  });

  return null;
}
