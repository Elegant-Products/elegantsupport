import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useLiveEvents, useLookUpTicket } from "../api/queries";
import { useToast } from "../components/toast";
import { alertNotification } from "../notifications/alerts";
import { ticketPath } from "../screens/inbox/links";

/** Keeps the inbox current as things happen, says when a new chat arrives, and plays the sound or shows the desktop notification the agent asked for. */
export function LiveUpdates() {
  const { t } = useTranslation("inbox");
  const { showToast } = useToast();
  const navigate = useNavigate();
  const lookUpTicket = useLookUpTicket();

  /** Opens the ticket in the view it belongs to, the way the bell's panel does. */
  function openTicket(ticketId: string) {
    lookUpTicket.mutate(ticketId, { onSuccess: (ticket) => navigate(ticketPath(ticket.id, ticket.status, ticket.snoozedUntil)) });
  }

  useLiveEvents((event) => {
    if (event.type === "notification_created") {
      alertNotification(event.notification, event.delivery, () => openTicket(event.notification.ticketId));
    }
    if (event.type === "chat_arrived") {
      const openChat = () => navigate(`/inbox/chats/${event.ticketId}`);
      showToast(t("chat.arrived", { name: event.customerName }), "info", { label: t("chat.openChat"), onSelect: openChat });
    }
  });

  return null;
}
