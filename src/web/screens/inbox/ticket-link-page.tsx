import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useParams } from "react-router";
import { ApiError } from "../../api/client";
import { useEnterTicketWorkspace, useTicket } from "../../api/queries";
import { SectionError, Spinner } from "../../components/states";
import { ticketPath } from "./links";

const NOT_FOUND = 404;

/**
 * /tickets/:ticketId opens the ticket in the view it lives in. Notifications link here
 * (public/sw.js, the desktop app): the server knows the ticket, not the dashboard's views.
 * A ticket that isn't in this workspace may be in another of the person's, so it moves them there.
 */
export function TicketLinkPage() {
  const { t } = useTranslation("notifications");
  const { ticketId } = useParams();
  const ticket = useTicket(ticketId);
  const enterWorkspace = useEnterTicketWorkspace();
  const { mutate: enter } = enterWorkspace;
  const notInThisWorkspace = ticket.error instanceof ApiError && ticket.error.status === NOT_FOUND;

  useEffect(() => {
    if (notInThisWorkspace && ticketId) {
      enter(ticketId);
    }
  }, [notInThisWorkspace, ticketId, enter]);

  if (ticket.data) {
    return <Navigate to={ticketPath(ticket.data.id, ticket.data.status, ticket.data.snoozedUntil)} replace />;
  }
  const failed = notInThisWorkspace ? enterWorkspace.isError : ticket.isError;
  if (failed) {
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
