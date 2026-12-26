import type { StoreCustomerSnapshot, StoreOrder, StoreSubscription } from "../../../shared/types";

/**
 * What the example's store (getassistant.io) knows about each demo customer, by email:
 * the Assistant for Basecamp plan their company bought and the orders that paid for it.
 * One plan covers a whole Basecamp account, with no limit on users, so each company has
 * one payer and their teammates aren't in the store. They match the customers' tickets:
 * Marco is on monthly and asks about yearly, Kwame bought the lifetime plan, and Hannah
 * subscribed by mistake when Priya already pays yearly. Plans have no licence key.
 */

const DAY = 24 * 60 * 60_000;

function daysFromNow(days: number): string {
  return new Date(Date.now() + days * DAY).toISOString();
}

type AfbPlan = "monthly" | "yearly" | "lifetime";

/** Assistant for Basecamp's real prices in cents (getassistant.io): $29 a month, $290 a year, or the lifetime plan at its current offer, $699.30 once. */
const PRICES: Record<AfbPlan, number> = { monthly: 2900, yearly: 29000, lifetime: 69930 };

/** How long each payment covers. The lifetime plan is paid once and never renews. */
const PERIOD_DAYS: Record<AfbPlan, number | null> = { monthly: 30, yearly: 365, lifetime: null };

const PLAN_NAMES: Record<AfbPlan, string> = { monthly: "Monthly", yearly: "Yearly", lifetime: "Lifetime" };

interface DemoPlan {
  /** Numbers the subscription and its orders, so ids and invoice numbers differ between customers. */
  number: number;
  plan: AfbPlan;
  /** How many days ago the newest payment was made. */
  lastPaidDaysAgo: number;
  /** How many payments so far. Always one for the lifetime plan. */
  paymentsMade: number;
}

const DEMO_PLANS: Record<string, DemoPlan> = {
  "ava@divigallery.com": { number: 101, plan: "yearly", lastPaidDaysAgo: 225, paymentsMade: 1 },
  "marco@collabwp.com": { number: 102, plan: "monthly", lastPaidDaysAgo: 18, paymentsMade: 5 },
  "priya@getdivivault.com": { number: 103, plan: "yearly", lastPaidDaysAgo: 31, paymentsMade: 1 },
  "tom@shipbench.ai": { number: 104, plan: "monthly", lastPaidDaysAgo: 10, paymentsMade: 7 },
  "kwame@divicake.com": { number: 105, plan: "lifetime", lastPaidDaysAgo: 60, paymentsMade: 1 },
  "hannah@getdivivault.com": { number: 106, plan: "monthly", lastPaidDaysAgo: 6, paymentsMade: 1 },
};

/** Newest first, as the store lists orders. */
function ordersFor(demo: DemoPlan): StoreOrder[] {
  // The lifetime plan has a single payment, so its period never counts.
  let periodDays = PERIOD_DAYS[demo.plan];
  if (periodDays === null) {
    periodDays = 0;
  }
  const orders: StoreOrder[] = [];
  for (let paymentsAgo = 0; paymentsAgo < demo.paymentsMade; paymentsAgo++) {
    const id = demo.number * 10 + paymentsAgo;
    const createdAt = daysFromNow(-(demo.lastPaidDaysAgo + periodDays * paymentsAgo));
    orders.push({
      id: String(id),
      invoiceNumber: `INV-${id}`,
      createdAt,
      total: PRICES[demo.plan],
      currency: "USD",
      status: "completed",
      paymentStatus: "paid",
    });
  }
  return orders;
}

/** A monthly or yearly plan renews one period after its newest payment. The lifetime plan has no subscription. */
function subscriptionsFor(demo: DemoPlan): StoreSubscription[] {
  const periodDays = PERIOD_DAYS[demo.plan];
  if (periodDays === null) {
    return [];
  }
  return [
    {
      id: `sub_${demo.number}`,
      product: `${PLAN_NAMES[demo.plan]} plan`,
      status: "active",
      amount: PRICES[demo.plan],
      interval: demo.plan,
      nextBillingAt: daysFromNow(periodDays - demo.lastPaidDaysAgo),
    },
  ];
}

/** The store's answer for this email, or null when it has no customer with it. */
export function demoStoreSnapshot(email: string): StoreCustomerSnapshot | null {
  const demo = DEMO_PLANS[email.toLowerCase()];
  if (!demo) {
    return null;
  }
  const orders = ordersFor(demo);
  let lifetimeValue = 0;
  for (const order of orders) {
    lifetimeValue += order.total;
  }
  return {
    found: true,
    customerId: String(demo.number),
    adminUrl: "https://getassistant.io",
    lifetimeValue,
    purchaseCount: orders.length,
    currency: "USD",
    licences: [],
    licencesUnavailable: null,
    subscriptions: subscriptionsFor(demo),
    orders,
  };
}
