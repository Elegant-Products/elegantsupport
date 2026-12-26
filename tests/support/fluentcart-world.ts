import { env } from "cloudflare:workers";
import { vi } from "vitest";
import type { Id } from "../../src/shared/types";
import { customers } from "../../src/worker/db/schema";
import { saveFluentCartSettings } from "../../src/worker/domain/fluentcart-settings";
import { newId } from "../../src/worker/lib/ids";
import { db } from "./world";

/**
 * Store connector tests: a FluentCart store that answers like the one in FluentCart's
 * REST API docs (dev.fluentcart.com/restapi), shaped from their examples. Every request
 * to the store is answered here; nothing reaches a real site.
 */

export const STORE_URL = "https://shop.lumenplugins.com";
/** WordPress itself lives in a folder of the store's site, so its admin does too. */
export const WORDPRESS_URL = "https://shop.lumenplugins.com/wp";
export const STORE_USERNAME = "support-bot";
export const APPLICATION_PASSWORD = "abcd EFGH ijkl MNOP qrst UVWX";
/** The email the demo customer bought with; the helpdesk keeps it lower-case. */
export const TOM_EMAIL = "tom@shipbench.ai";
export const TOM_LICENCE_KEY = "LUMEN-A1B2-C3D4-7F3A";

/** Connects FluentCart for the workspace, as Settings → FluentCart saves it. */
export async function connectFluentCart(workspaceId: Id): Promise<void> {
  await saveFluentCartSettings(
    db,
    env.SETTINGS_ENCRYPTION_KEY,
    workspaceId,
    { storeUrl: STORE_URL, username: STORE_USERNAME, applicationPassword: APPLICATION_PASSWORD },
    new Date(),
  );
}

export async function addCustomer(workspaceId: Id, email: string): Promise<Id> {
  const customerId = newId("cu");
  const now = new Date().toISOString();
  await db
    .insert(customers)
    .values({ id: customerId, workspaceId, name: "Tom Becker", email, company: null, createdAt: now, lastSeenAt: null, trashedAt: null });
  return customerId;
}

// ---------- The store's answers, as FluentCart documents them ----------

function customerSearch() {
  return {
    customers: {
      total: 2,
      per_page: 50,
      current_page: 1,
      last_page: 1,
      data: [
        // A search for the email also finds a longer address that contains it.
        { id: 12, email: "tom@shipbench.ai.au", first_name: "Tom", last_name: "Brown", purchase_count: 9, ltv: 99900 },
        {
          id: 7,
          user_id: 5,
          email: "Tom@ShipBench.ai",
          first_name: "Tom",
          last_name: "Becker",
          full_name: "Tom Becker",
          status: "active",
          purchase_value: 46700,
          purchase_count: "3",
          ltv: 46700,
          first_purchase_date: "2025-06-10 09:15:00",
          last_purchase_date: "2026-09-20 14:25:00",
        },
      ],
    },
  };
}

function customerOrders() {
  return {
    orders: {
      total: 3,
      per_page: 10,
      current_page: 1,
      last_page: 1,
      data: [
        {
          id: 42,
          invoice_no: "INV-042",
          customer_id: 7,
          status: "completed",
          payment_status: "paid",
          payment_method: "stripe",
          currency: "EUR",
          total_amount: 19900,
          created_at: "2026-09-20 14:25:00",
        },
        {
          id: 35,
          invoice_no: "INV-035",
          customer_id: 7,
          status: "completed",
          payment_status: "paid",
          payment_method: "stripe",
          currency: "EUR",
          total_amount: 7900,
          created_at: "2026-02-05 11:30:00",
        },
        {
          id: 28,
          invoice_no: "INV-028",
          customer_id: 7,
          status: "refunded",
          payment_status: "refunded",
          payment_method: "paypal",
          currency: "EUR",
          total_amount: 18900,
          created_at: "2025-06-10 09:15:00",
        },
      ],
    },
  };
}

function subscriptionSearch() {
  return {
    data: {
      current_page: 1,
      data: [
        {
          id: 15,
          status: "active",
          item_name: "Lumen Forms Pro - Business Annual",
          parent_order_id: 42,
          customer_id: 7,
          billing_interval: "yearly",
          recurring_amount: 19900,
          next_billing_date: "2026-11-17 14:25:00",
        },
        // Someone else's subscription whose item name matched the search.
        {
          id: 16,
          status: "active",
          item_name: "tom@shipbench.ai setup",
          customer_id: 18,
          billing_interval: "monthly",
          recurring_amount: 1900,
          next_billing_date: "2026-11-01 09:00:00",
        },
      ],
      per_page: 50,
      total: 2,
      last_page: 1,
    },
  };
}

/** The licence list searched by Tom's email; the search also matches another customer's licence, which must be left out. */
function licenceSearch() {
  return {
    licenses: {
      current_page: 1,
      data: [
        {
          id: 1,
          status: "active",
          limit: 3,
          activation_count: 3,
          license_key: TOM_LICENCE_KEY,
          product_id: 10,
          variation_id: 15,
          order_id: 42,
          customer_id: 7,
          expiration_date: "2026-11-17 14:25:00",
          product_variant: { id: 15, variation_title: "Business", price: 19900, product_id: 10 },
          order: { id: 42, invoice_no: "INV-042", status: "completed", total_amount: 19900 },
          product: { ID: 10, post_title: "Lumen Forms Pro" },
          activations_count: 3,
        },
        {
          id: 2,
          status: "active",
          limit: 0,
          activation_count: 5,
          license_key: "LIFE-0000-1111-9Z8Y",
          product_id: 11,
          customer_id: 7,
          expiration_date: null,
          product_variant: { id: 21, variation_title: "Agency" },
          product: { ID: 11, post_title: "Lumen Checkout" },
        },
        {
          id: 3,
          status: "inactive",
          limit: 1,
          activation_count: 0,
          license_key: "OTHER-0000-2222-1Q2W",
          product_id: 10,
          customer_id: 18,
          expiration_date: "2027-01-01 00:00:00",
          product_variant: { id: 14, variation_title: "Personal" },
          product: { ID: 10, post_title: "Lumen Forms Pro" },
        },
      ],
      per_page: 50,
      total: 3,
      last_page: 1,
    },
  };
}

/** One licence with its sites. FluentCart puts the product and the activations beside it, not in it. */
function oneLicence(id: number) {
  const { data } = licenceSearch().licenses;
  const found = data.find((licence) => licence.id === id);
  if (!found) {
    return null;
  }
  const { product, ...license } = found;
  return {
    license,
    product,
    activations: [
      { id: 91, license_id: id, site_id: 61, status: "active", is_local: "0", site: { id: 61, site_url: "shipbench.ai" } },
      { id: 92, license_id: id, site_id: 62, status: "active", is_local: "1", site: { id: 62, site_url: "shipbench.test" } },
    ],
  };
}

// ---------- The stand-in store ----------

export interface StoreCall {
  url: URL;
  authorization: string | null;
  method: string;
  /** What a change sent; null for a read. */
  body: unknown;
}

/** How the stand-in answers: per part of the API, a JSON body (the docs' examples by default), a refusal, or no answer. */
export interface StoreBehaviour {
  customers?: number | "unreachable";
  subscriptions?: number;
  licences?: number;
  /** Changing a licence, while reading still works. */
  licenceChanges?: number | "unreachable";
}

const WORDPRESS_ERRORS: Record<number, { code: string; message: string }> = {
  401: { code: "incorrect_password", message: "The provided password is an invalid application password." },
  403: { code: "rest_forbidden", message: "Sorry, you are not allowed to do that." },
  404: { code: "rest_no_route", message: "No route was found matching the URL and request method." },
  500: { code: "internal_server_error", message: "There has been a critical error on this website." },
};

function refusal(status: number): Response {
  return Response.json({ ...WORDPRESS_ERRORS[status], data: { status } }, { status });
}

function answerFor(path: string, behaviour: StoreBehaviour): Response {
  if (path.startsWith("/licensing/")) {
    if (behaviour.licences) {
      return refusal(behaviour.licences);
    }
    const oneLicenceId = path.match(/^\/licensing\/licenses\/(\d+)$/)?.[1];
    if (oneLicenceId === undefined) {
      return Response.json(licenceSearch());
    }
    const licence = oneLicence(Number(oneLicenceId));
    if (licence === null) {
      return Response.json({ data: { message: "License not found" }, code: "fluent_cart_entity_not_found" }, { status: 404 });
    }
    return Response.json(licence);
  }
  if (path.startsWith("/subscriptions")) {
    if (behaviour.subscriptions) {
      return refusal(behaviour.subscriptions);
    }
    return Response.json(subscriptionSearch());
  }
  if (path.endsWith("/orders")) {
    return Response.json(customerOrders());
  }
  if (typeof behaviour.customers === "number") {
    return refusal(behaviour.customers);
  }
  return Response.json(customerSearch());
}

function answerForChange(behaviour: StoreBehaviour): Response {
  if (behaviour.licenceChanges === "unreachable") {
    throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
  }
  if (behaviour.licenceChanges) {
    return refusal(behaviour.licenceChanges);
  }
  return Response.json({ message: "License updated successfully" });
}

/** Answers every request to the store and returns them, as the store received them. */
export function stubFluentCart(behaviour: StoreBehaviour = {}): StoreCall[] {
  const calls: StoreCall[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const isChange = request.method !== "GET";
    calls.push({ url, authorization: request.headers.get("Authorization"), method: request.method, body: isChange ? await request.json() : null });
    if (behaviour.customers === "unreachable") {
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    }
    if (url.pathname === "/wp-json/") {
      return Response.json({ url: WORDPRESS_URL });
    }
    if (isChange) {
      return answerForChange(behaviour);
    }
    const path = url.pathname.replace("/wp-json/fluent-cart/v2", "");
    return answerFor(path, behaviour);
  });
  return calls;
}
