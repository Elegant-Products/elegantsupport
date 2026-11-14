import type { StoreCustomerSnapshot, StoreOrder, StoreSubscription } from "../../../shared/types";

/**
 * What the example's FluentCart store (elegantproducts.ai) knows about each demo
 * customer, by email: one yearly licence each, renewed by a subscription, and the
 * orders that paid for it. They match the customers' tickets: Marco's licence expired
 * last week, Ava uses 9 of her 25 sites, Hannah's purchase was refunded. Lucía and
 * Jake never bought anything, so the store doesn't know them. Priya also pays
 * yearly for Assistant for Basecamp, which has no licence key: one plan covers
 * a whole Basecamp account, with no limit on users.
 */

const DAY = 24 * 60 * 60_000;

function daysFromNow(days: number): string {
  return new Date(Date.now() + days * DAY).toISOString();
}

/** Yearly prices in cents, by product and plan. */
const PRICES: Record<string, number> = {
  "ElegantForms Pro Personal": 4900,
  "ElegantForms Pro Business": 9900,
  "ElegantForms Pro Agency": 19900,
  "ElegantCheckout Personal": 5900,
  "ElegantCheckout Business": 12900,
  "ElegantCheckout Agency": 24900,
};

interface DemoLicence {
  /** Numbers the licence, its subscription and its orders, so ids and invoice numbers differ between customers. */
  number: number;
  product: string;
  plan: string;
  status: "active" | "expired" | "disabled";
  sitesUsed: number;
  siteLimit: number;
  keyEnding: string;
  /** When it expires (a negative number: it already has), and when the subscription renews it while active. */
  expiresInDays: number;
  /** How many yearly orders paid for it so far. */
  yearsPaid: number;
  /** The newest order was refunded. */
  refunded?: boolean;
}

function order(licence: DemoLicence, yearsAgo: number, total: number): StoreOrder {
  const id = licence.number * 10 + yearsAgo;
  const createdAt = daysFromNow(licence.expiresInDays - 365 * (yearsAgo + 1));
  let status = "completed";
  let paymentStatus = "paid";
  if (licence.refunded && yearsAgo === 0) {
    status = "refunded";
    paymentStatus = "refunded";
  }
  return { id: String(id), invoiceNumber: `INV-${id}`, createdAt, total, currency: "USD", status, paymentStatus };
}

function snapshotFor(licence: DemoLicence): StoreCustomerSnapshot {
  const price = PRICES[`${licence.product} ${licence.plan}`];
  const orders: StoreOrder[] = [];
  let lifetimeValue = 0;
  for (let yearsAgo = 0; yearsAgo < licence.yearsPaid; yearsAgo++) {
    const paid = order(licence, yearsAgo, price);
    orders.push(paid);
    if (paid.status === "completed") {
      lifetimeValue += price;
    }
  }
  const subscriptions: StoreSubscription[] = [];
  if (licence.status === "active") {
    subscriptions.push({
      id: `sub_${licence.number}`,
      product: `${licence.product} - ${licence.plan} Annual`,
      status: "active",
      amount: price,
      interval: "yearly",
      nextBillingAt: daysFromNow(licence.expiresInDays),
    });
  }
  return {
    found: true,
    lifetimeValue,
    purchaseCount: orders.length,
    currency: "USD",
    licences: [
      {
        id: String(licence.number),
        product: licence.product,
        plan: licence.plan,
        status: licence.status,
        expiresAt: daysFromNow(licence.expiresInDays),
        sitesUsed: licence.sitesUsed,
        siteLimit: licence.siteLimit,
        keyEnding: licence.keyEnding,
      },
    ],
    licencesUnavailable: null,
    subscriptions,
    orders,
  };
}

const DEMO_LICENCES: Record<string, DemoLicence> = {
  "ava@brightpixel.studio": {
    number: 101,
    product: "ElegantForms Pro",
    plan: "Agency",
    status: "active",
    sitesUsed: 9,
    siteLimit: 25,
    keyEnding: "Q7XA",
    expiresInDays: 140,
    yearsPaid: 1,
  },
  "marco@rossidesign.it": {
    number: 102,
    product: "ElegantForms Pro",
    plan: "Personal",
    status: "expired",
    sitesUsed: 1,
    siteLimit: 1,
    keyEnding: "M3RC",
    expiresInDays: -7,
    yearsPaid: 1,
  },
  "priya@shopnest.co": {
    number: 103,
    product: "ElegantCheckout",
    plan: "Business",
    status: "active",
    sitesUsed: 2,
    siteLimit: 3,
    keyEnding: "P9NV",
    expiresInDays: 300,
    yearsPaid: 1,
  },
  "tom@beckerwerk.de": {
    number: 104,
    product: "ElegantForms Pro",
    plan: "Business",
    status: "active",
    sitesUsed: 3,
    siteLimit: 3,
    keyEnding: "7F3A",
    expiresInDays: 20,
    yearsPaid: 2,
  },
  "kwame@greenleafhosting.com": {
    number: 105,
    product: "ElegantCheckout",
    plan: "Agency",
    status: "active",
    sitesUsed: 31,
    siteLimit: 50,
    keyEnding: "K2WM",
    expiresInDays: 60,
    yearsPaid: 1,
  },
  "hannah@clarkebakes.co.uk": {
    number: 106,
    product: "ElegantForms Pro",
    plan: "Personal",
    status: "disabled",
    sitesUsed: 0,
    siteLimit: 1,
    keyEnding: "H4NC",
    expiresInDays: 353,
    yearsPaid: 1,
    refunded: true,
  },
  "noah@devcrate.io": {
    number: 107,
    product: "ElegantCheckout",
    plan: "Personal",
    status: "active",
    sitesUsed: 1,
    siteLimit: 1,
    keyEnding: "N0AH",
    expiresInDays: 200,
    yearsPaid: 1,
  },
  "elena@northwindcrafts.com": {
    number: 108,
    product: "ElegantForms Pro",
    plan: "Business",
    status: "active",
    sitesUsed: 2,
    siteLimit: 3,
    keyEnding: "E1NA",
    expiresInDays: 250,
    yearsPaid: 1,
  },
};

/** Assistant for Basecamp's real prices in cents (getassistant.io): $29 a month or $290 a year. */
const AFB_PRICES = { monthly: 2900, yearly: 29000 };
const AFB_PERIOD_DAYS = { monthly: 30, yearly: 365 };
const AFB_PLAN_NAMES = { monthly: "Monthly", yearly: "Yearly" };

interface DemoAfbSubscription {
  /** Numbers the subscription and its orders, like DemoLicence.number. */
  number: number;
  interval: "monthly" | "yearly";
  renewsInDays: number;
  paymentsMade: number;
}

const DEMO_AFB_SUBSCRIPTIONS: Record<string, DemoAfbSubscription> = {
  "priya@shopnest.co": { number: 201, interval: "yearly", renewsInDays: 334, paymentsMade: 1 },
};

/** Newest first, as the store lists orders. Every demo order has a date. */
function newestOrderFirst(a: StoreOrder, b: StoreOrder): number {
  return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
}

/** Adds an Assistant for Basecamp subscription and the orders that paid for it to a customer's snapshot. */
function addAfbSubscription(snapshot: StoreCustomerSnapshot, afb: DemoAfbSubscription): void {
  const price = AFB_PRICES[afb.interval];
  const periodDays = AFB_PERIOD_DAYS[afb.interval];
  for (let paymentsAgo = 0; paymentsAgo < afb.paymentsMade; paymentsAgo++) {
    const id = afb.number * 10 + paymentsAgo;
    const createdAt = daysFromNow(afb.renewsInDays - periodDays * (paymentsAgo + 1));
    snapshot.orders.push({ id: String(id), invoiceNumber: `INV-${id}`, createdAt, total: price, currency: "USD", status: "completed", paymentStatus: "paid" });
    snapshot.lifetimeValue += price;
  }
  snapshot.orders.sort(newestOrderFirst);
  snapshot.purchaseCount = snapshot.orders.length;
  snapshot.subscriptions.push({
    id: `sub_${afb.number}`,
    product: `Assistant for Basecamp - ${AFB_PLAN_NAMES[afb.interval]}`,
    status: "active",
    amount: price,
    interval: afb.interval,
    nextBillingAt: daysFromNow(afb.renewsInDays),
  });
}

/** The store's answer for this email, or null when it has no customer with it. */
export function demoStoreSnapshot(email: string): StoreCustomerSnapshot | null {
  const licence = DEMO_LICENCES[email.toLowerCase()];
  if (!licence) {
    return null;
  }
  const snapshot = snapshotFor(licence);
  const afb = DEMO_AFB_SUBSCRIPTIONS[email.toLowerCase()];
  if (afb) {
    addAfbSubscription(snapshot, afb);
  }
  return snapshot;
}
