import type { StoreCustomerSnapshot, StoreOrder, StoreSubscription } from "../../../shared/types";

/**
 * What the example's FluentCart store (lumenplugins.com) knows about each demo
 * customer, by email: one yearly licence each, renewed by a subscription, and the
 * orders that paid for it. They match the customers' tickets: Marco's licence expired
 * last week, Ava uses 9 of her 25 sites, Hannah's purchase was refunded. Lucía and
 * Jake never bought anything, so the store doesn't know them.
 */

const DAY = 24 * 60 * 60_000;

function daysFromNow(days: number): string {
  return new Date(Date.now() + days * DAY).toISOString();
}

/** Yearly prices in cents, by product and plan. */
const PRICES: Record<string, number> = {
  "Lumen Forms Pro Personal": 4900,
  "Lumen Forms Pro Business": 9900,
  "Lumen Forms Pro Agency": 19900,
  "Lumen Checkout Personal": 5900,
  "Lumen Checkout Business": 12900,
  "Lumen Checkout Agency": 24900,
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
    product: "Lumen Forms Pro",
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
    product: "Lumen Forms Pro",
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
    product: "Lumen Checkout",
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
    product: "Lumen Forms Pro",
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
    product: "Lumen Checkout",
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
    product: "Lumen Forms Pro",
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
    product: "Lumen Checkout",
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
    product: "Lumen Forms Pro",
    plan: "Business",
    status: "active",
    sitesUsed: 2,
    siteLimit: 3,
    keyEnding: "E1NA",
    expiresInDays: 250,
    yearsPaid: 1,
  },
};

/** The store's answer for this email, or null when it has no customer with it. */
export function demoStoreSnapshot(email: string): StoreCustomerSnapshot | null {
  const licence = DEMO_LICENCES[email.toLowerCase()];
  if (!licence) {
    return null;
  }
  return snapshotFor(licence);
}
