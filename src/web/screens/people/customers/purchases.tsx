import type { ReactNode } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { AlertTriangle, RefreshCw, ShoppingBag } from "lucide-react";
import type { StoreCustomerSnapshot, StoreOrder, StorePurchases, StoreSubscription, Ticket } from "../../../../shared/types";
import { useCustomerPurchases, useRefreshCustomerPurchases } from "../../../api/queries";
import type { BadgeTone } from "../../../components/badges";
import { Button, IconButton } from "../../../components/button";
import { Callout } from "../../../components/callout";
import { Panel } from "../../../components/layout";
import { PropertyList, PropertyRow, PropertyTextRow } from "../../../components/property-list";
import { SidebarCard, SidebarCardFootnote, SidebarCardSubheading, SidebarCardText } from "../../../components/sidebar-card";
import { SectionError, Skeleton, SkeletonRows } from "../../../components/states";
import { formatDate, formatNumber, formatStoreAmount, relativeTime } from "../../../lib/format";
import { PurchaseLicence } from "./purchase-licence";
import { purchaseProblems } from "./purchase-problems";
import { PurchaseRecordRow, StoreRecordLink, type StoreAdmin } from "./purchase-record-row";

/**
 * A customer's purchases from each connected store (FluentCart…): what they have
 * spent, their licences, subscriptions and newest orders, looked up live by their
 * email, with anything wrong at the top. The ticket sidebar shows a card per store, the
 * customer page a panel per store; both show the same body, and a ticket's can also copy
 * a licence's key and list its sites. With no store connected, nothing shows.
 */

/** In the ticket sidebar, the newest few orders; the customer page shows every order the store sent. */
const SIDEBAR_ORDERS = 3;

const ORDER_TONES: Record<string, BadgeTone> = { completed: "success", processing: "info", "on-hold": "warn", failed: "danger" };
const SUBSCRIPTION_TONES: Record<string, BadgeTone> = { active: "success", trialing: "info", failing: "danger", past_due: "danger", expired: "warn" };
/** Subscriptions that will bill again. */
const BILLING_SUBSCRIPTIONS = ["active", "trialing"];
/** A checkout that was started and never paid: not something the customer has. */
const NEVER_STARTED_SUBSCRIPTION = "intended";

/** The ticket sidebar's cards. */
export function PurchaseCards({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation("stores");
  const customerId = ticket.customerId;
  const purchases = useCustomerPurchases(customerId);

  if (purchases.isPending) {
    return (
      <SidebarCard title={t("card.title")} icon={<ShoppingBag className="size-4" />}>
        <div className="px-2.5 pb-3" aria-busy="true">
          <Skeleton className="h-24 w-full" />
        </div>
      </SidebarCard>
    );
  }
  if (purchases.isError) {
    return <SectionError what={t("card.title")} onRetry={() => void purchases.refetch()} retrying={purchases.isFetching} />;
  }

  return (
    <>
      {purchases.data.map((store) => (
        <SidebarCard
          key={store.connector}
          title={t("card.title")}
          icon={<ShoppingBag className="size-4" />}
          action={<RefreshButton customerId={customerId} storeName={store.storeName} />}
        >
          <StoreBody customerId={customerId} store={store} ticket={ticket} />
          <StoreFootnote store={store} />
        </SidebarCard>
      ))}
    </>
  );
}

/** The customer page's panels. */
export function PurchasePanels({ customerId }: { customerId: string }) {
  const { t } = useTranslation("stores");
  const purchases = useCustomerPurchases(customerId);

  if (purchases.isPending) {
    return (
      <Panel title={t("card.title")}>
        <SkeletonRows rows={4} />
      </Panel>
    );
  }
  if (purchases.isError) {
    return <SectionError what={t("card.title")} onRetry={() => void purchases.refetch()} retrying={purchases.isFetching} />;
  }

  return (
    <>
      {purchases.data.map((store) => (
        <Panel
          key={store.connector}
          title={t("card.title")}
          description={<StoreFootnoteText store={store} />}
          actions={<RefreshButton customerId={customerId} storeName={store.storeName} />}
        >
          <StoreBody customerId={customerId} store={store} ticket={null} />
        </Panel>
      ))}
    </>
  );
}

function RefreshButton({ customerId, storeName }: { customerId: string; storeName: string }) {
  const { t } = useTranslation("stores");
  const refresh = useRefreshCustomerPurchases(customerId);
  return (
    <IconButton size="small" label={t("card.refresh", { store: storeName })} onClick={() => refresh.mutate()} disabled={refresh.isPending}>
      <RefreshCw className="size-4" aria-hidden="true" />
    </IconButton>
  );
}

/** "From elegantproducts.ai, updated 3 min ago". */
function StoreFootnoteText({ store }: { store: StorePurchases }) {
  const { t } = useTranslation("stores");
  if (store.fetchedAt === null) {
    return t("card.from", { store: store.storeName });
  }
  return t("card.fromUpdated", { store: store.storeName, time: relativeTime(store.fetchedAt, t) });
}

function StoreFootnote({ store }: { store: StorePurchases }) {
  return (
    <SidebarCardFootnote>
      <StoreFootnoteText store={store} />
    </SidebarCardFootnote>
  );
}

/** One store's answer: a problem, nothing found, or what they bought. An older answer shows under a note when the store couldn't be read again. */
function StoreBody({ customerId, store, ticket }: { customerId: string; store: StorePurchases; ticket: Ticket | null }) {
  const { t } = useTranslation("stores");

  if (store.snapshot === null) {
    // The API sends a problem whenever there is no snapshot.
    let problem = "unexpectedAnswer";
    if (store.problem !== null) {
      problem = store.problem;
    }
    return <StoreProblemNote customerId={customerId} message={t(`problems.${problem}`)} />;
  }
  let staleNote: ReactNode = null;
  if (store.problem !== null && store.fetchedAt !== null) {
    const message = t("card.stale", { store: store.storeName, time: relativeTime(store.fetchedAt, t) });
    staleNote = <StoreProblemNote customerId={customerId} message={message} />;
  }
  if (!store.snapshot.found) {
    return (
      <>
        {staleNote}
        <SidebarCardText>{t("card.notFound", { store: store.storeName })}</SidebarCardText>
      </>
    );
  }
  const admin: StoreAdmin = { connector: store.connector, adminUrl: store.snapshot.adminUrl, licenceActions: store.licenceActions };
  let orders = store.snapshot.orders;
  if (ticket !== null) {
    orders = orders.slice(0, SIDEBAR_ORDERS);
  }
  return (
    <>
      {staleNote}
      {ticket !== null && !ticket.customerEmailConfirmed ? <UnconfirmedEmail /> : null}
      <Problems problems={purchaseProblems(store.snapshot, t)} />
      <Totals snapshot={store.snapshot} admin={admin} />
      <Licences snapshot={store.snapshot} admin={admin} ticket={ticket} />
      <Subscriptions snapshot={store.snapshot} admin={admin} />
      <Orders orders={orders} admin={admin} />
    </>
  );
}

/** Why the store couldn't be read, with Retry, which asks it again. */
function StoreProblemNote({ customerId, message }: { customerId: string; message: string }) {
  const { t } = useTranslation();
  const refresh = useRefreshCustomerPurchases(customerId);
  return (
    <div role="alert" className="flex flex-col items-start gap-2 px-2.5 pt-0.5 pb-2.5">
      <p className="text-[13px] text-danger">{message}</p>
      <Button size="small" onClick={() => refresh.mutate()} loading={refresh.isPending}>
        {t("actions.retry")}
      </Button>
    </div>
  );
}

/** The purchases belong to whoever owns the address, who may not be the person in the chat. */
function UnconfirmedEmail() {
  const { t } = useTranslation("stores");
  return (
    <div className="px-1.5 pb-2">
      <Callout tone="warn" title={t("unconfirmedEmail.title")}>
        {t("unconfirmedEmail.body")}
      </Callout>
    </div>
  );
}

function Problems({ problems }: { problems: string[] }) {
  const { t } = useTranslation("stores");
  if (problems.length === 0) {
    return null;
  }
  return (
    <ul aria-label={t("purchaseProblems.label")} className="flex flex-col gap-1.5 px-2.5 pt-0.5 pb-2.5">
      {problems.map((problem) => (
        <li key={problem} className="flex items-start gap-2 text-[13px] text-ink">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warn" aria-hidden="true" />
          <span className="min-w-0 break-words">{problem}</span>
        </li>
      ))}
    </ul>
  );
}

function Totals({ snapshot, admin }: { snapshot: StoreCustomerSnapshot; admin: StoreAdmin }) {
  const { t } = useTranslation("stores");
  return (
    <PropertyList>
      <PropertyRow label={t("card.customer")}>
        <StoreRecordLink admin={admin} kind="customer" id={snapshot.customerId}>
          {t(`card.openCustomer.${admin.connector}`)}
        </StoreRecordLink>
      </PropertyRow>
      <PropertyTextRow label={t("card.lifetimeValue")} value={formatStoreAmount(snapshot.lifetimeValue, snapshot.currency)} />
      <PropertyTextRow label={t("card.orderCount")} value={formatNumber(snapshot.purchaseCount)} />
    </PropertyList>
  );
}

function Licences({ snapshot, admin, ticket }: { snapshot: StoreCustomerSnapshot; admin: StoreAdmin; ticket: Ticket | null }) {
  const { t } = useTranslation("stores");
  let body: ReactNode;
  if (snapshot.licencesUnavailable === "notSupported") {
    body = <SidebarCardText>{t(`card.licencesNotSupported.${admin.connector}`)}</SidebarCardText>;
  } else if (snapshot.licencesUnavailable === "missingPermission") {
    body = <SidebarCardText>{t("card.licencesNoPermission")}</SidebarCardText>;
  } else if (snapshot.licences.length === 0) {
    body = <SidebarCardText>{t("card.noLicences")}</SidebarCardText>;
  } else {
    body = snapshot.licences.map((licence) => <PurchaseLicence key={licence.id} admin={admin} licence={licence} ticket={ticket} />);
  }
  return (
    <>
      <SidebarCardSubheading>{t("card.licences")}</SidebarCardSubheading>
      {body}
    </>
  );
}

function isBilling(subscription: StoreSubscription): boolean {
  return BILLING_SUBSCRIPTIONS.includes(subscription.status);
}

/** The ones still billing first, then the ended ones. */
function Subscriptions({ snapshot, admin }: { snapshot: StoreCustomerSnapshot; admin: StoreAdmin }) {
  const { t } = useTranslation("stores");
  const started = snapshot.subscriptions.filter((subscription) => subscription.status !== NEVER_STARTED_SUBSCRIPTION);
  if (started.length === 0) {
    return null;
  }
  const billing = started.filter(isBilling);
  const ended = started.filter((subscription) => !isBilling(subscription));
  return (
    <>
      <SidebarCardSubheading>{t("card.subscriptions")}</SidebarCardSubheading>
      <PropertyList>
        {[...billing, ...ended].map((subscription) => (
          <PurchaseRecordRow
            key={subscription.id}
            admin={admin}
            kind="subscription"
            id={subscription.id}
            name={subscription.product}
            detail={renewal(subscription, snapshot.currency, t)}
            status={subscription.status}
            tone={SUBSCRIPTION_TONES[subscription.status] ?? "neutral"}
          />
        ))}
      </PropertyList>
    </>
  );
}

/** "Renews at $99.00 on 17 Nov 2026", without the date when the store gives none. Just the price once it no longer bills. */
function renewal(subscription: StoreSubscription, currency: string | null, t: TFunction): string {
  const amount = formatStoreAmount(subscription.amount, currency);
  if (!isBilling(subscription)) {
    return amount;
  }
  if (subscription.nextBillingAt === null) {
    return t("card.renewsAt", { amount });
  }
  return t("card.renewsOn", { amount, date: formatDate(subscription.nextBillingAt) });
}

function Orders({ orders, admin }: { orders: StoreOrder[]; admin: StoreAdmin }) {
  const { t } = useTranslation("stores");
  if (orders.length === 0) {
    return null;
  }
  return (
    <>
      <SidebarCardSubheading>{t("card.recentOrders")}</SidebarCardSubheading>
      <PropertyList>
        {orders.map((order) => (
          <PurchaseRecordRow
            key={order.id}
            admin={admin}
            kind="order"
            id={order.id}
            name={order.invoiceNumber}
            detail={dateAndAmount(order)}
            status={order.status}
            tone={ORDER_TONES[order.status] ?? "neutral"}
          />
        ))}
      </PropertyList>
    </>
  );
}

/** "20 Sept 2026 · €199.00". */
function dateAndAmount(order: StoreOrder): string {
  const amount = formatStoreAmount(order.total, order.currency);
  if (order.createdAt === null) {
    return amount;
  }
  return `${formatDate(order.createdAt)} · ${amount}`;
}
