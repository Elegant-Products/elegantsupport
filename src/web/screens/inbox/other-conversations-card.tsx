import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { MessagesSquare } from "lucide-react";
import type { Ticket, TicketSummary } from "../../../shared/types";
import { useCustomerTickets } from "../../api/queries";
import { StatusBadge } from "../../components/badges";
import { SidebarCard, SidebarCardText } from "../../components/sidebar-card";
import { SectionError, Skeleton } from "../../components/states";
import { firstName, relativeTime } from "../../lib/format";
import { ticketPath } from "./links";

/** The customer's other conversations, or a calm line when this is their first. */
export function OtherConversationsCard({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation("inbox");
  const tickets = useCustomerTickets(ticket.customerId);
  const title = t("details.otherConversations");
  const icon = <MessagesSquare className="size-4" />;

  if (tickets.isPending) {
    return (
      <SidebarCard title={title} icon={icon}>
        <div className="px-2.5 pb-3" aria-busy="true">
          <Skeleton className="h-10 w-full" />
        </div>
      </SidebarCard>
    );
  }
  if (tickets.isError) {
    return <SectionError what={title} onRetry={() => void tickets.refetch()} retrying={tickets.isFetching} />;
  }

  const others = otherThan(tickets.data, ticket.id);
  return (
    <SidebarCard title={title} icon={icon}>
      {others.length === 0 ? (
        <SidebarCardText>{t("details.firstConversation", { name: firstName(ticket.customerName) })}</SidebarCardText>
      ) : (
        <ConversationLinks tickets={others} />
      )}
    </SidebarCard>
  );
}

function otherThan(tickets: TicketSummary[], currentTicketId: string): TicketSummary[] {
  const others: TicketSummary[] = [];
  for (const ticket of tickets) {
    if (ticket.id !== currentTicketId) {
      others.push(ticket);
    }
  }
  return others;
}

function ConversationLinks({ tickets }: { tickets: TicketSummary[] }) {
  const { t } = useTranslation("inbox");
  return (
    <ul className="flex flex-col">
      {tickets.map((ticket) => (
        <li key={ticket.id}>
          <Link to={ticketPath(ticket.id, ticket.status, ticket.snoozedUntil)} className="flex flex-col gap-1 rounded-md px-2.5 py-2 hover:bg-sunken">
            <span className="truncate text-[13px] font-medium text-ink">{ticket.subject}</span>
            <span className="flex items-center gap-2 text-xs text-muted">
              <StatusBadge status={ticket.status} />
              {relativeTime(ticket.lastMessageAt, t)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
