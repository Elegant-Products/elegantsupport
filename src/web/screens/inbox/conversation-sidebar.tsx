import { useTranslation } from "react-i18next";
import type { Ticket } from "../../../shared/types";
import { CustomerCard } from "./customer-card";
import { OtherConversationsCard } from "./other-conversations-card";
import { PurchaseCards } from "../people/customers/purchases";
import { TicketProperties } from "./ticket-properties";
import { shownWhenWide } from "./inbox-layout";
import { cx } from "../../lib/cx";

/**
 * The ticket page's right column: a stack of cards for the ticket's
 * Overview, the customer, their purchases from each connected store and their other conversations. Each
 * card loads on its own. A ticket in Trash, or merged into another, shows no
 * Overview, since it can't be changed. It shows only when the inbox is wide (inbox-layout.ts).
 */
export function ConversationSidebar({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation("inbox");
  const canChange = ticket.trashedAt === null && ticket.mergedInto === null;

  return (
    <aside
      aria-label={t("details.label")}
      className={cx(shownWhenWide, "w-[300px] shrink-0 flex-col gap-3 overflow-y-auto border-l border-line bg-sunken p-3")}
    >
      {canChange ? <TicketProperties ticket={ticket} /> : null}
      <CustomerCard customerId={ticket.customerId} />
      <PurchaseCards customerId={ticket.customerId} />
      <OtherConversationsCard ticket={ticket} />
    </aside>
  );
}
