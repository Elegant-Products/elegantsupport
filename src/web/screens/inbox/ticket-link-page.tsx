import { useTranslation } from "react-i18next";
import { Navigate, useParams } from "react-router";
import { useTicket } from "../../api/queries";
import { SectionError, Spinner } from "../../components/states";
import { ticketPath } from "./links";

/**
 * /tickets/:ticketId opens the ticket in the view it lives in. Push notifications
 * link here (public/sw.js): the server knows the ticket, not the dashboard's views.
 */
export function TicketLinkPage() {
  const { t } = useTranslation("notifications");
  const { ticketId } = useParams();
  const ticket = useTicket(ticketId);

  if (ticket.data) {
    return <Navigate to={ticketPath(ticket.data.id, ticket.data.status, ticket.data.snoozedUntil)} replace />;
  }
  if (ticket.isError) {
    return (
      <div className="p-6">
        <SectionError what={t("ticketLink.what")} onRetry={() => void ticket.refetch()} retrying={ticket.isFetching} />
      </div>
    );
  }
  return (
    <div className="flex justify-center p-10">
      <Spinner />
    </div>
  );
}
