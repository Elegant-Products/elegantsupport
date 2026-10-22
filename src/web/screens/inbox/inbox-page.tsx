import { useParams } from "react-router";
import { TicketList } from "./ticket-list";
import { Conversation } from "./conversation";
import { CustomerSidebar } from "./customer-sidebar";
import { useTicket } from "../../api/queries";
import { useInboxFilter } from "./use-inbox-filter";

/**
 * The inbox: the ticket list, the open conversation, and
 * the customer's details. The views, mailboxes and tags sit in the app
 * sidebar (InboxSubnav). The view, ticket and filters live in the URL so a
 * link opens exactly the same place.
 */
export function InboxPage() {
  const params = useParams();
  const ticketId = params.ticketId;
  const filter = useInboxFilter();
  const ticket = useTicket(ticketId);

  return (
    <div className="flex h-full min-h-0">
      <TicketList filter={filter} selectedTicketId={ticketId} />
      <Conversation ticketId={ticketId} />
      {ticket.data ? <CustomerSidebar customerId={ticket.data.customerId} currentTicketId={ticket.data.id} /> : null}
    </div>
  );
}
