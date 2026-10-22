import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import type { Ticket } from "../../../shared/types";
import { useCustomer, useCustomerTickets } from "../../api/queries";
import { Avatar, StatusBadge } from "../../components/badges";
import { DetailList } from "../../components/layout";
import { SectionError, Skeleton } from "../../components/states";
import { formatDate, relativeTime } from "../../lib/format";
import { LicenceBadge, licenceSourceName } from "../people/customers/licence-badge";
import { ticketPath } from "./links";
import { TicketProperties } from "./ticket-properties";

/**
 * The ticket's properties, then who the customer is, their licence, and
 * their other tickets. Each part loads on its own. A ticket in Trash shows
 * no properties, since it can't be changed there.
 */
export function CustomerSidebar({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation("inbox");

  return (
    <aside
      aria-label={t("customer.label")}
      className="flex w-[300px] shrink-0 flex-col gap-5 overflow-y-auto border-l border-line bg-surface p-5 max-xl:hidden"
    >
      {ticket.trashedAt === null ? <TicketProperties ticket={ticket} /> : null}
      <CustomerDetails customerId={ticket.customerId} />
      <OtherTickets customerId={ticket.customerId} currentTicketId={ticket.id} />
    </aside>
  );
}

function CustomerDetails({ customerId }: { customerId: string }) {
  const { t } = useTranslation("inbox");
  const customer = useCustomer(customerId);

  if (customer.isPending) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="size-11 rounded-full" />
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-3 w-44" />
      </div>
    );
  }
  if (customer.isError || !customer.data) {
    return <SectionError what={t("customer.label")} onRetry={() => void customer.refetch()} retrying={customer.isFetching} />;
  }

  const data = customer.data;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Avatar name={data.name} size={44} />
        <div className="flex flex-col">
          <p className="text-[15px] font-semibold text-ink">{data.name}</p>
          <Link to={`/people/customers/${data.id}`} className="text-[13px] font-medium text-brand-ink hover:underline">
            {t("customer.viewProfile")}
          </Link>
        </div>
      </div>
      <DetailList
        items={[
          { label: t("customer.email"), value: data.email },
          { label: t("customer.company"), value: data.company ?? "–" },
          { label: t("customer.customerSince"), value: formatDate(data.createdAt) },
          { label: t("customer.lastSeen"), value: relativeTime(data.lastSeenAt, t) },
        ]}
      />
      <div className="flex flex-col gap-2.5 border-t border-line pt-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[13px] font-semibold">{t("customer.licence")}</h3>
          {data.licence ? <LicenceBadge status={data.licence.status} /> : null}
        </div>
        {data.licence ? (
          <>
            <DetailList
              items={[
                { label: t("customer.product"), value: data.licence.product },
                { label: t("customer.plan"), value: data.licence.plan },
                { label: t("customer.sites"), value: data.licence.sites },
                { label: t("customer.renews"), value: data.licence.renewsAt ? formatDate(data.licence.renewsAt) : "–" },
              ]}
            />
            <p className="text-xs text-muted">{t("customer.licenceFrom", { source: licenceSourceName(data.licence.source, t) })}</p>
          </>
        ) : (
          <p className="text-[13px] text-muted">{t("customer.noLicence")}</p>
        )}
      </div>
    </div>
  );
}

function OtherTickets({ customerId, currentTicketId }: { customerId: string; currentTicketId: string }) {
  const { t } = useTranslation("inbox");
  const tickets = useCustomerTickets(customerId);
  const others = tickets.data?.filter((ticket) => ticket.id !== currentTicketId) ?? [];

  return (
    <div className="flex flex-col gap-2.5 border-t border-line pt-4">
      <h3 className="text-[13px] font-semibold">{t("customer.otherTickets")}</h3>
      {tickets.isPending ? <Skeleton className="h-10 w-full" /> : null}
      {tickets.isError ? <SectionError what={t("customer.otherTickets")} onRetry={() => void tickets.refetch()} retrying={tickets.isFetching} /> : null}
      {tickets.data && others.length === 0 ? <p className="text-[13px] text-muted">{t("customer.noOtherTickets")}</p> : null}
      <ul className="flex flex-col gap-1">
        {others.map((ticket) => (
          <li key={ticket.id}>
            <Link to={ticketPath(ticket.id, ticket.status)} className="flex flex-col gap-1 rounded-md px-2 py-2 hover:bg-sunken">
              <span className="truncate text-[13px] font-medium text-ink">{ticket.subject}</span>
              <span className="flex items-center gap-2 text-xs text-muted">
                <StatusBadge status={ticket.status} />
                {relativeTime(ticket.lastMessageAt, t)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
