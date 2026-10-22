import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SectionPage } from "../components/section-layout";
import type { TFunction } from "i18next";
import { Receipt } from "lucide-react";
import type { Billing, BillingAddOn, Invoice } from "../../shared/types";
import { Button } from "../components/button";
import { Badge, type BadgeTone } from "../components/badges";
import { Callout } from "../components/callout";
import { DetailList, Panel } from "../components/layout";
import { EmptyState, InlineMessage, SectionError, Skeleton } from "../components/states";
import { Table, TableBody, TableHeader, TableRow, Td, Th } from "../components/table";
import { Switch } from "../components/toggles";
import { useToast } from "../components/toast";
import { formatDate, formatMoney } from "../lib/format";
import { errorMessage } from "../lib/validation";
import { useBilling, useSetAddOn } from "./queries";

/** Settings > Billing: the plan, optional add-ons and past invoices. */
export function BillingSettings() {
  const { t } = useTranslation("cloud");
  const billing = useBilling();

  return (
    <SectionPage title={t("billing.title")} description={t("billing.description")}>
      {billing.isPending ? <BillingSkeleton /> : null}
      {billing.isError ? <SectionError what={t("billing.title")} onRetry={() => void billing.refetch()} retrying={billing.isFetching} /> : null}
      {billing.data ? (
        <>
          <PlanPanel billing={billing.data} />
          <AddOnsPanel addOns={billing.data.addOns} />
          <InvoicesPanel invoices={billing.data.invoices} />
        </>
      ) : null}
    </SectionPage>
  );
}

function BillingSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <Skeleton className="h-52" />
      <Skeleton className="h-40" />
      <Skeleton className="h-32" />
    </div>
  );
}

// ---------- Plan ----------

const statusTones: Record<Billing["status"], BadgeTone> = { trialing: "info", active: "success", past_due: "danger" };

function PlanPanel({ billing }: { billing: Billing }) {
  const { t } = useTranslation("cloud");
  const [paymentNoteShown, setPaymentNoteShown] = useState(false);

  const items = [
    { label: t("billing.plan.plan"), value: billing.planName },
    { label: t("billing.plan.price"), value: t("billing.plan.priceValue", { price: formatMoney(billing.pricePerMonth) }) },
    { label: t("billing.plan.status"), value: <Badge tone={statusTones[billing.status]}>{t(`billing.plan.statuses.${billing.status}`)}</Badge> },
    dateRow(billing, t),
    { label: t("billing.plan.paymentMethod"), value: paymentMethodText(billing, t) },
  ];

  const buttonLabel = billing.cardLast4 ? t("billing.plan.updatePayment") : t("billing.plan.addPayment");

  return (
    <Panel title={t("billing.plan.title")}>
      <DetailList items={items} />
      {billing.status === "past_due" ? <InlineMessage tone="error">{t("billing.plan.pastDue")}</InlineMessage> : null}
      <div className="flex flex-col items-start gap-3">
        <Button variant="primary" onClick={() => setPaymentNoteShown(true)}>
          {buttonLabel}
        </Button>
        {paymentNoteShown ? <Callout tone="info">{t("billing.plan.paymentsNotConnected")}</Callout> : null}
      </div>
    </Panel>
  );
}

function dateRow(plan: Billing, t: TFunction): { label: string; value: string } {
  if (plan.status === "trialing" && plan.trialEndsAt) {
    return { label: t("cloud:billing.plan.trialEnds"), value: formatDate(plan.trialEndsAt) };
  }
  const renewal = plan.renewsAt ? formatDate(plan.renewsAt) : "–";
  return { label: t("cloud:billing.plan.renews"), value: renewal };
}

function paymentMethodText(plan: Billing, t: TFunction): string {
  if (plan.cardLast4) {
    return t("cloud:billing.plan.cardEnding", { last4: plan.cardLast4 });
  }
  return t("cloud:billing.plan.noCard");
}

// ---------- Add-ons ----------

function AddOnsPanel({ addOns }: { addOns: BillingAddOn[] }) {
  const { t } = useTranslation("cloud");
  return (
    <Panel title={t("billing.addOns.title")} description={t("billing.addOns.description")}>
      <ul className="flex flex-col divide-y divide-line">
        {addOns.map((addOn) => (
          <li key={addOn.id} className="py-4 first:pt-0 last:pb-0">
            <AddOnRow addOn={addOn} />
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function AddOnRow({ addOn }: { addOn: BillingAddOn }) {
  if (addOn.pricePerMonth === null) {
    return <UnpricedAddOn addOn={addOn} />;
  }
  return <PricedAddOn addOn={addOn} price={addOn.pricePerMonth} />;
}

/** An add-on with no price yet cannot be bought, so the only action is the waitlist. */
function UnpricedAddOn({ addOn }: { addOn: BillingAddOn }) {
  const { t } = useTranslation("cloud");
  const { showToast } = useToast();
  const [onWaitlist, setOnWaitlist] = useState(false);

  function joinWaitlist() {
    setOnWaitlist(true);
    showToast(t("billing.addOns.waitlistJoined", { name: addOn.name }));
  }

  return (
    // The text keeps at least 14rem; when the row is tighter, the button wraps under it.
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 flex-[1_1_14rem] flex-col gap-0.5">
        <p className="font-medium text-ink">{addOn.name}</p>
        <p className="text-[13px] text-muted">{addOn.description}</p>
        <p className="text-[13px] text-text">{t("billing.addOns.priceComingSoon")}</p>
      </div>
      {onWaitlist ? <Badge tone="success">{t("billing.addOns.onWaitlist")}</Badge> : <Button onClick={joinWaitlist}>{t("billing.addOns.joinWaitlist")}</Button>}
    </div>
  );
}

function PricedAddOn({ addOn, price }: { addOn: BillingAddOn; price: number }) {
  const { t } = useTranslation("cloud");
  const { showToast } = useToast();
  const setAddOn = useSetAddOn();

  function toggle(active: boolean) {
    setAddOn.mutate(
      { addOnId: addOn.id, active },
      { onSuccess: () => showToast(t(active ? "billing.addOns.turnedOn" : "billing.addOns.turnedOff", { name: addOn.name })) },
    );
  }

  const description = `${addOn.description} ${t("billing.addOns.pricePerMonth", { price: formatMoney(price) })}`;

  const toggleError = errorMessage(setAddOn.error, t("common:states.saveFailed"));

  return (
    <div className="flex flex-col gap-2">
      <Switch label={addOn.name} description={description} checked={addOn.active} onChange={toggle} disabled={setAddOn.isPending} />
      {toggleError ? <InlineMessage tone="error">{toggleError}</InlineMessage> : null}
    </div>
  );
}

// ---------- Invoices ----------

function InvoicesPanel({ invoices }: { invoices: Invoice[] }) {
  const { t } = useTranslation("cloud");
  return (
    <Panel title={t("billing.invoices.title")}>
      {invoices.length === 0 ? (
        <EmptyState icon={<Receipt className="size-5" />} title={t("billing.invoices.emptyTitle")} body={t("billing.invoices.emptyBody")} />
      ) : (
        <InvoiceTable invoices={invoices} />
      )}
    </Panel>
  );
}

function InvoiceTable({ invoices }: { invoices: Invoice[] }) {
  const { t } = useTranslation("cloud");
  return (
    <Table caption={t("billing.invoices.title")}>
      <TableHeader>
        <Th>{t("billing.invoices.number")}</Th>
        <Th>{t("billing.invoices.date")}</Th>
        <Th>{t("billing.invoices.amount")}</Th>
        <Th>{t("billing.invoices.status")}</Th>
      </TableHeader>
      <TableBody>
        {invoices.map((invoice) => (
          <TableRow key={invoice.id}>
            <Td>
              <span className="font-medium text-ink">{invoice.number}</span>
            </Td>
            <Td>{formatDate(invoice.issuedAt)}</Td>
            <Td numeric>{formatMoney(invoice.amount)}</Td>
            <Td>
              <Badge tone={invoice.status === "paid" ? "success" : "warn"}>{t(`billing.invoices.statuses.${invoice.status}`)}</Badge>
            </Td>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
