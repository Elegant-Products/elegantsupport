import { useTranslation } from "react-i18next";
import type { Ticket } from "../../../shared/types";
import { CustomerCard } from "./customer-card";
import { LicenceCard } from "./licence-card";
import { OtherConversationsCard } from "./other-conversations-card";
import { TicketProperties } from "./ticket-properties";

/**
 * The ticket page's right column: a stack of cards for the ticket's
 * Overview, the customer, their licence and their other conversations. Each
 * card loads on its own. A ticket in Trash shows no Overview, since it can't
 * be changed there.
 */
export function ConversationSidebar({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation("inbox");

  return (
    <aside aria-label={t("details.label")} className="flex w-[300px] shrink-0 flex-col gap-3 overflow-y-auto border-l border-line bg-sunken p-3 max-xl:hidden">
      {ticket.trashedAt === null ? <TicketProperties ticket={ticket} /> : null}
      <CustomerCard customerId={ticket.customerId} />
      <LicenceCard customerId={ticket.customerId} />
      <OtherConversationsCard ticket={ticket} />
    </aside>
  );
}
