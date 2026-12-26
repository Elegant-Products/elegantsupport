import type { TFunction } from "i18next";
import { licenceName } from "../../../../shared/stores";
import type { StoreCustomerSnapshot, StoreLicence, StoreSubscription } from "../../../../shared/types";
import { formatNumber, relativeTime } from "../../../lib/format";

/**
 * What is wrong with a customer's purchases, one sentence each, for the top of the card:
 * often the reason they are writing. Empty when nothing is wrong.
 */
export function purchaseProblems(snapshot: StoreCustomerSnapshot, t: TFunction): string[] {
  const problems: string[] = [];
  for (const licence of snapshot.licences) {
    problems.push(...licenceProblems(licence, t));
  }
  for (const subscription of newestPerProduct(snapshot.subscriptions)) {
    if (PROBLEM_SUBSCRIPTIONS.includes(subscription.status)) {
      problems.push(t(`stores:purchaseProblems.subscription.${subscription.status}`, { name: subscription.product }));
    }
  }
  return problems;
}

/** The store's statuses for a subscription that stopped, or whose payment is failing. */
const PROBLEM_SUBSCRIPTIONS = ["canceled", "expired", "paused", "failing", "past_due"];

/** A store can keep a licence "active" for a while after its expiry date, so the date counts too. */
function licenceProblems(licence: StoreLicence, t: TFunction): string[] {
  const name = licenceName(licence);
  if (licence.status === "disabled") {
    return [t("stores:purchaseProblems.licenceDisabled", { name })];
  }
  const problems: string[] = [];
  const pastExpiry = licence.expiresAt !== null && new Date(licence.expiresAt).getTime() < Date.now();
  if (pastExpiry) {
    problems.push(t("stores:purchaseProblems.licenceExpiredSince", { name, when: relativeTime(licence.expiresAt, t) }));
  } else if (licence.status === "expired") {
    problems.push(t("stores:purchaseProblems.licenceExpired", { name }));
  }
  if (licence.siteLimit !== null && licence.sitesUsed >= licence.siteLimit) {
    const used = formatNumber(licence.sitesUsed);
    const limit = formatNumber(licence.siteLimit);
    problems.push(t("stores:purchaseProblems.siteLimit", { name, used, limit }));
  }
  return problems;
}

/** Someone who cancelled and subscribed again has no problem, so only each product's newest subscription counts. The store lists the newest first. */
function newestPerProduct(subscriptions: StoreSubscription[]): StoreSubscription[] {
  const newest = new Map<string, StoreSubscription>();
  for (const subscription of subscriptions) {
    if (!newest.has(subscription.product)) {
      newest.set(subscription.product, subscription);
    }
  }
  return [...newest.values()];
}
