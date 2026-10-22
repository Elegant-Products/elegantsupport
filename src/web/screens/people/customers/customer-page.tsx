import type { ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useTranslation } from "react-i18next";
import { KeyRound, MessageSquare, Trash2, UserX } from "lucide-react";
import type { Customer } from "../../../../shared/types";
import { useCustomer, useCustomerTickets } from "../../../api/queries";
import { Avatar, StatusBadge } from "../../../components/badges";
import { Button, ButtonLink } from "../../../components/button";
import { Card, DetailList, PageHeader, Panel } from "../../../components/layout";
import { EmptyState, InlineMessage, SectionError, Skeleton, SkeletonRows } from "../../../components/states";
import { formatDate, relativeTime } from "../../../lib/format";
import { isNotFound } from "../../../lib/validation";
import { TrashedNotice } from "../../../trash/trashed-notice";
import { useTrashActions } from "../../../trash/use-trash-actions";
import { ticketPath } from "../../inbox/links";
import { LicenceBadge, licenceSourceName } from "./licence-badge";
import { CustomerRatingsPanel } from "./customer-ratings-panel";

/** One customer: who they are, their licence, every ticket they have opened and the ratings they gave. Each panel loads on its own. */
export function CustomerPage() {
  const params = useParams();
  const customerId = params.customerId ?? "";
  const customer = useCustomer(customerId);

  if (isNotFound(customer.error)) {
    return <CustomerNotFound />;
  }

  return (
    <div className="flex flex-col gap-6">
      {customer.data && customer.data.trashedAt !== null ? <TrashedCustomerNotice customer={customer.data} trashedAt={customer.data.trashedAt} /> : null}
      <CustomerHeader customerId={customerId} />
      <div className="grid items-start gap-6 @3xl:grid-cols-2">
        <DetailsPanel customerId={customerId} />
        <LicencePanel customerId={customerId} />
      </div>
      <TicketsPanel customerId={customerId} />
      <CustomerRatingsPanel customerId={customerId} />
    </div>
  );
}

/** A customer in Trash, opened by their address. Their details stay readable; Restore brings them back to the list. */
function TrashedCustomerNotice({ customer, trashedAt }: { customer: Customer; trashedAt: string }) {
  const { t } = useTranslation("trash");
  return <TrashedNotice target={{ kind: "customer", id: customer.id, name: customer.name }} trashedAt={trashedAt} title={t("notice.customer")} />;
}

function CustomerNotFound() {
  const { t } = useTranslation("customers");
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <EmptyState
          icon={<UserX className="size-5" />}
          title={t("detail.notFound.title")}
          body={t("detail.notFound.body")}
          action={<ButtonLink to="/people/customers">{t("detail.notFound.action")}</ButtonLink>}
        />
      </Card>
    </div>
  );
}

function CustomerHeader({ customerId }: { customerId: string }) {
  const { t } = useTranslation("customers");
  const customer = useCustomer(customerId);

  if (customer.isPending) {
    return (
      <div className="flex items-center gap-4">
        <Skeleton className="size-12 rounded-full" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-3.5 w-64" />
        </div>
      </div>
    );
  }
  if (customer.isError || !customer.data) {
    return <SectionError what={t("detail.customer.what")} onRetry={() => void customer.refetch()} retrying={customer.isFetching} />;
  }

  const data = customer.data;
  const contact = data.company ? t("detail.contact", { email: data.email, company: data.company }) : data.email;
  let actions: ReactNode = null;
  if (data.trashedAt === null) {
    actions = <MoveCustomerToTrash customer={data} />;
  }
  return (
    <div className="flex items-start gap-4">
      <Avatar name={data.name} size={48} />
      <div className="min-w-0 flex-1">
        <PageHeader title={data.name} description={contact} actions={actions} />
      </div>
    </div>
  );
}

/** Their conversations stay where they are; the customer leaves the list and search until restored. */
function MoveCustomerToTrash({ customer }: { customer: Customer }) {
  const { t } = useTranslation("trash");
  const navigate = useNavigate();
  const trash = useTrashActions();

  function moveToTrash() {
    void trash.moveToTrash({ kind: "customer", id: customer.id, name: customer.name }, () => navigate("/people/customers"));
  }

  return (
    <>
      {trash.error ? <InlineMessage tone="error">{trash.error}</InlineMessage> : null}
      <Button icon={<Trash2 className="size-4" aria-hidden="true" />} onClick={moveToTrash} loading={trash.isMoving}>
        {t("actions.move")}
      </Button>
    </>
  );
}

function DetailsPanel({ customerId }: { customerId: string }) {
  const { t } = useTranslation("customers");
  const customer = useCustomer(customerId);

  if (customer.isPending) {
    return (
      <Panel title={t("detail.details.title")}>
        <SkeletonRows rows={4} />
      </Panel>
    );
  }
  if (customer.isError || !customer.data) {
    return <SectionError what={t("detail.details.title")} onRetry={() => void customer.refetch()} retrying={customer.isFetching} />;
  }

  const data = customer.data;
  return (
    <Panel title={t("detail.details.title")}>
      <DetailList
        items={[
          { label: t("detail.details.email"), value: data.email },
          { label: t("detail.details.company"), value: data.company ?? t("detail.none") },
          { label: t("detail.details.customerSince"), value: formatDate(data.createdAt) },
          { label: t("detail.details.lastSeen"), value: relativeTime(data.lastSeenAt, t) },
        ]}
      />
    </Panel>
  );
}

function LicencePanel({ customerId }: { customerId: string }) {
  const { t } = useTranslation("customers");
  const customer = useCustomer(customerId);

  if (customer.isPending) {
    return (
      <Panel title={t("detail.licence.title")}>
        <SkeletonRows rows={4} />
      </Panel>
    );
  }
  if (customer.isError || !customer.data) {
    return <SectionError what={t("detail.licence.what")} onRetry={() => void customer.refetch()} retrying={customer.isFetching} />;
  }

  const { licence, email } = customer.data;
  if (!licence) {
    return (
      <Panel title={t("detail.licence.title")}>
        <EmptyState
          icon={<KeyRound className="size-5" />}
          title={t("detail.licence.emptyTitle")}
          body={t("detail.licence.emptyBody", { email })}
          className="py-6"
        />
      </Panel>
    );
  }

  const renews = licence.renewsAt ? formatDate(licence.renewsAt) : t("detail.none");
  return (
    <Panel title={t("detail.licence.title")} actions={<LicenceBadge status={licence.status} />}>
      <DetailList
        items={[
          { label: t("detail.licence.product"), value: licence.product },
          { label: t("detail.licence.plan"), value: licence.plan },
          { label: t("detail.licence.sites"), value: licence.sites },
          { label: t("detail.licence.renews"), value: renews },
          { label: t("detail.licence.source"), value: licenceSourceName(licence.source, t) },
        ]}
      />
    </Panel>
  );
}

function TicketsPanel({ customerId }: { customerId: string }) {
  const { t } = useTranslation("customers");
  const tickets = useCustomerTickets(customerId);

  if (tickets.isPending) {
    return (
      <Panel title={t("detail.tickets.title")}>
        <SkeletonRows rows={3} />
      </Panel>
    );
  }
  if (tickets.isError || !tickets.data) {
    return <SectionError what={t("detail.tickets.what")} onRetry={() => void tickets.refetch()} retrying={tickets.isFetching} />;
  }

  const ticketList = tickets.data;
  if (ticketList.length === 0) {
    return (
      <Panel title={t("detail.tickets.title")}>
        <EmptyState icon={<MessageSquare className="size-5" />} title={t("detail.tickets.emptyTitle")} body={t("detail.tickets.emptyBody")} className="py-6" />
      </Panel>
    );
  }

  return (
    <Panel title={t("detail.tickets.title")} description={t("detail.tickets.count", { count: ticketList.length })}>
      <ul className="-my-2 flex flex-col divide-y divide-line">
        {ticketList.map((ticket) => (
          <li key={ticket.id}>
            <Link
              to={ticketPath(ticket.id, ticket.status, ticket.snoozedUntil)}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 hover:text-brand-ink"
            >
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink">{ticket.subject}</span>
              <StatusBadge status={ticket.status} />
              <span className="w-24 shrink-0 text-right text-xs text-muted">{relativeTime(ticket.lastMessageAt, t)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
