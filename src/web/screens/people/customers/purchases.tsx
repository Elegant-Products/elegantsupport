import type { ReactNode } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { RefreshCw, ShoppingBag } from "lucide-react";
import type { StoreCustomerSnapshot, StoreLicence, StoreOrder, StorePurchases, StoreSubscription } from "../../../../shared/types";
import { useCustomerPurchases, useRefreshCustomerPurchases } from "../../../api/queries";
import { Badge, type BadgeTone } from "../../../components/badges";
import { Button, IconButton } from "../../../components/button";
import { Panel } from "../../../components/layout";
import { PropertyList, PropertyRow, PropertyTextRow } from "../../../components/property-list";
import { SidebarCard, SidebarCardFootnote, SidebarCardSubheading, SidebarCardText } from "../../../components/sidebar-card";
import { SectionError, Skeleton, SkeletonRows } from "../../../components/states";
import { formatDate, formatNumber, formatStoreAmount, relativeTime } from "../../../lib/format";

/**
 * A customer's purchases from each connected store (FluentCart…): what they have
 * spent, their licences, active subscriptions and newest orders, looked up live by
 * their email. The ticket sidebar shows a card per store, the customer page a panel
 * per store; both show the same body. With no store connected, nothing shows.
 */

/** In the ticket sidebar, the newest few orders; the customer page shows every order the store sent. */
const SIDEBAR_ORDERS = 3;

const LICENCE_TONES: Record<string, BadgeTone> = { active: "success", expired: "warn", disabled: "neutral" };
const ORDER_TONES: Record<string, BadgeTone> = { completed: "success", processing: "info", "on-hold": "warn", failed: "danger" };
/** Subscriptions that still bill. The store's other statuses (cancelled, expired…) aren't shown. */
const BILLING_SUBSCRIPTIONS = ["active", "trialing"];

/** The ticket sidebar's cards. */
export function PurchaseCards({ customerId }: { customerId: string }) {
  const { t } = useTranslation("stores");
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
          <StoreBody customerId={customerId} store={store} ordersShown={SIDEBAR_ORDERS} />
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
          <StoreBody customerId={customerId} store={store} ordersShown={null} />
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
function StoreBody({ customerId, store, ordersShown }: { customerId: string; store: StorePurchases; ordersShown: number | null }) {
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
  return (
    <>
      {staleNote}
      <Totals snapshot={store.snapshot} />
      <Licences snapshot={store.snapshot} connector={store.connector} />
      <Subscriptions snapshot={store.snapshot} />
      <Orders orders={store.snapshot.orders} ordersShown={ordersShown} />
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

function Totals({ snapshot }: { snapshot: StoreCustomerSnapshot }) {
  const { t } = useTranslation("stores");
  return (
    <PropertyList>
      <PropertyTextRow label={t("card.lifetimeValue")} value={formatStoreAmount(snapshot.lifetimeValue, snapshot.currency)} />
      <PropertyTextRow label={t("card.orderCount")} value={formatNumber(snapshot.purchaseCount)} />
    </PropertyList>
  );
}

function Licences({ snapshot, connector }: { snapshot: StoreCustomerSnapshot; connector: StorePurchases["connector"] }) {
  const { t } = useTranslation("stores");
  let body: ReactNode;
  if (snapshot.licencesUnavailable === "notSupported") {
    body = <SidebarCardText>{t(`card.licencesNotSupported.${connector}`)}</SidebarCardText>;
  } else if (snapshot.licencesUnavailable === "missingPermission") {
    body = <SidebarCardText>{t("card.licencesNoPermission")}</SidebarCardText>;
  } else if (snapshot.licences.length === 0) {
    body = <SidebarCardText>{t("card.noLicences")}</SidebarCardText>;
  } else {
    body = snapshot.licences.map((licence) => <LicenceRows key={licence.id} licence={licence} />);
  }
  return (
    <>
      <SidebarCardSubheading>{t("card.licences")}</SidebarCardSubheading>
      {body}
    </>
  );
}

function licenceName(licence: StoreLicence): string {
  if (licence.plan === null) {
    return licence.product;
  }
  return `${licence.product} ${licence.plan}`;
}

/** Product and status, when it expires, sites used of the limit, and the key's last four characters. The full key never reaches the dashboard. */
function LicenceRows({ licence }: { licence: StoreLicence }) {
  const { t } = useTranslation("stores");
  let expires = t("card.lifetime");
  if (licence.expiresAt !== null) {
    expires = formatDate(licence.expiresAt);
  }
  let sites: string;
  if (licence.siteLimit === null) {
    sites = t("card.sitesUnlimited", { used: formatNumber(licence.sitesUsed) });
  } else {
    sites = t("card.sitesOf", { used: formatNumber(licence.sitesUsed), limit: formatNumber(licence.siteLimit) });
  }
  return (
    <PropertyList>
      <PropertyRow label={licenceName(licence)}>
        <Badge tone={LICENCE_TONES[licence.status] ?? "neutral"}>{statusLabel(licence.status, t)}</Badge>
      </PropertyRow>
      <PropertyTextRow label={t("card.expires")} value={expires} />
      <PropertyTextRow label={t("card.sites")} value={sites} />
      <PropertyTextRow label={t("card.key")} value={t("card.keyEnding", { ending: licence.keyEnding })} />
    </PropertyList>
  );
}

function Subscriptions({ snapshot }: { snapshot: StoreCustomerSnapshot }) {
  const { t } = useTranslation("stores");
  const billing: StoreSubscription[] = [];
  for (const subscription of snapshot.subscriptions) {
    if (BILLING_SUBSCRIPTIONS.includes(subscription.status)) {
      billing.push(subscription);
    }
  }
  if (billing.length === 0) {
    return null;
  }
  return (
    <>
      <SidebarCardSubheading>{t("card.subscriptions")}</SidebarCardSubheading>
      <PropertyList>
        {billing.map((subscription) => (
          <PropertyTextRow key={subscription.id} label={subscription.product} value={renewal(subscription, snapshot.currency, t)} />
        ))}
      </PropertyList>
    </>
  );
}

/** "$99.00 on 17 Nov 2026", or just the amount when the store gives no date. */
function renewal(subscription: StoreSubscription, currency: string | null, t: TFunction): string {
  const amount = formatStoreAmount(subscription.amount, currency);
  if (subscription.nextBillingAt === null) {
    return amount;
  }
  return t("card.renewsOn", { amount, date: formatDate(subscription.nextBillingAt) });
}

function Orders({ orders, ordersShown }: { orders: StoreOrder[]; ordersShown: number | null }) {
  const { t } = useTranslation("stores");
  if (orders.length === 0) {
    return null;
  }
  let shown = orders;
  if (ordersShown !== null) {
    shown = orders.slice(0, ordersShown);
  }
  return (
    <>
      <SidebarCardSubheading>{t("card.recentOrders")}</SidebarCardSubheading>
      <PropertyList>
        {shown.map((order) => (
          <OrderRow key={order.id} order={order} />
        ))}
      </PropertyList>
    </>
  );
}

/** Invoice number, then the date and amount with the order's status. The store's admin has no documented address per order, so there is no link. */
function OrderRow({ order }: { order: StoreOrder }) {
  const { t } = useTranslation("stores");
  const parts: string[] = [];
  if (order.createdAt !== null) {
    parts.push(formatDate(order.createdAt));
  }
  parts.push(formatStoreAmount(order.total, order.currency));
  return (
    <PropertyRow label={order.invoiceNumber}>
      <span className="text-[13px] text-ink">{parts.join(" · ")}</span>
      <Badge tone={ORDER_TONES[order.status] ?? "neutral"}>{statusLabel(order.status, t)}</Badge>
    </PropertyRow>
  );
}

/** The store's own word for a status, in the reader's language when it is one we know ("active", "completed"…). */
function statusLabel(status: string, t: TFunction): string {
  return t(`card.statuses.${status}`, { defaultValue: status });
}
