import { env } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FluentCartSettings, StoreConnectionTest, StorePurchases } from "../src/shared/types";
import { storeLookups, workspaceSettings } from "../src/worker/db/schema";
import { readFluentCartCredentials } from "../src/worker/domain/fluentcart-settings";
import { pruneOldRows } from "../src/worker/domain/pruning";
import { purchasesForEmail } from "../src/worker/domain/stores";
import {
  addCustomer,
  APPLICATION_PASSWORD,
  connectFluentCart,
  STORE_URL,
  STORE_USERNAME,
  stubFluentCart,
  TOM_EMAIL,
  TOM_LICENCE_KEY,
  WORDPRESS_URL,
} from "./support/fluentcart-world";
import { callTool, mcpCall } from "./support/mcp-world";
import { addAgent, addWorkspace, callApi, db, jsonRequest, signInAs, withCookie } from "./support/world";

afterEach(() => {
  vi.restoreAllMocks();
});

const MINUTE_MS = 60_000;

async function signedIn(roleId = "admin") {
  const workspaceId = await addWorkspace("Lumen Plugins");
  const me = await addAgent(workspaceId, { roleId });
  return { workspaceId, cookie: await signInAs(me) };
}

function saveSettings(cookie: string, body: unknown): Promise<Response> {
  return callApi("/settings/fluentcart", jsonRequest("PUT", body, cookie));
}

function sameOrigin(method: string, cookie: string): RequestInit {
  return { method, headers: { Cookie: cookie, "Sec-Fetch-Site": "same-origin" } };
}

async function readPurchases(cookie: string, customerId: string, refresh = false): Promise<StorePurchases[]> {
  const query = refresh ? "?refresh=1" : "";
  const response = await callApi(`/customers/${customerId}/purchases${query}`, withCookie(cookie));
  expect(response.status).toBe(200);
  return (await response.json()) as StorePurchases[];
}

const connection = { storeUrl: `${STORE_URL}/`, username: STORE_USERNAME, applicationPassword: APPLICATION_PASSWORD };

describe("Settings → FluentCart", () => {
  it("starts not connected", async () => {
    const { cookie } = await signedIn();
    const response = await callApi("/settings/fluentcart", withCookie(cookie));
    expect(await response.json()).toEqual({ connected: false, storeUrl: "", username: "", licenceActions: false });
  });

  it("stores the application password encrypted and never returns it", async () => {
    const { workspaceId, cookie } = await signedIn();
    const response = await saveSettings(cookie, connection);
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).not.toContain("abcd");
    expect(JSON.parse(text)).toEqual({ connected: true, storeUrl: STORE_URL, username: STORE_USERNAME, licenceActions: false });

    const read = await callApi("/settings/fluentcart", withCookie(cookie));
    expect(await read.text()).not.toContain("abcd");
    const [row] = await db
      .select()
      .from(workspaceSettings)
      .where(and(eq(workspaceSettings.workspaceId, workspaceId), eq(workspaceSettings.kind, "fluentCart")));
    expect(JSON.stringify(row.value)).not.toContain("abcd");
    const credentials = await readFluentCartCredentials(db, env.SETTINGS_ENCRYPTION_KEY, workspaceId);
    expect(credentials?.applicationPassword).toBe(APPLICATION_PASSWORD);
  });

  it("keeps the saved password for the same store and username, and asks for a new one when either changes", async () => {
    const { cookie } = await signedIn();
    await saveSettings(cookie, connection);
    expect((await saveSettings(cookie, { storeUrl: STORE_URL, username: STORE_USERNAME })).status).toBe(200);
    expect((await saveSettings(cookie, { storeUrl: STORE_URL, username: "someone-else" })).status).toBe(422);
    expect((await saveSettings(cookie, { storeUrl: "https://other-shop.example.com", username: STORE_USERNAME })).status).toBe(422);
  });

  it("asks for a password when connecting, and refuses an address that isn't https on a public host", async () => {
    const { cookie } = await signedIn();
    expect((await saveSettings(cookie, { storeUrl: STORE_URL, username: STORE_USERNAME })).status).toBe(422);
    expect((await saveSettings(cookie, { ...connection, storeUrl: "http://shop.lumenplugins.com" })).status).toBe(422);
    expect((await saveSettings(cookie, { ...connection, storeUrl: "https://localhost" })).status).toBe(422);
    expect((await saveSettings(cookie, { ...connection, storeUrl: "https://192.168.1.20" })).status).toBe(422);
    expect((await saveSettings(cookie, { ...connection, storeUrl: "https://shop.example.com/?page=1" })).status).toBe(422);
  });

  it("needs manageSettings to read, save, test or disconnect", async () => {
    const { cookie } = await signedIn("agent");
    expect((await callApi("/settings/fluentcart", withCookie(cookie))).status).toBe(403);
    expect((await saveSettings(cookie, connection)).status).toBe(403);
    expect((await callApi("/settings/fluentcart/test", jsonRequest("POST", {}, cookie))).status).toBe(403);
    expect((await callApi("/settings/fluentcart", sameOrigin("DELETE", cookie))).status).toBe(403);
  });

  it("disconnects: the credentials and the cached lookups go", async () => {
    const { workspaceId, cookie } = await signedIn();
    await connectFluentCart(workspaceId);
    const customerId = await addCustomer(workspaceId, TOM_EMAIL);
    stubFluentCart();
    await readPurchases(cookie, customerId);

    expect((await callApi("/settings/fluentcart", sameOrigin("DELETE", cookie))).status).toBe(204);
    expect(await readFluentCartCredentials(db, env.SETTINGS_ENCRYPTION_KEY, workspaceId)).toBeNull();
    expect(await db.select().from(storeLookups).where(eq(storeLookups.workspaceId, workspaceId))).toHaveLength(0);
    expect(await readPurchases(cookie, customerId)).toEqual([]);
  });
});

describe("Test connection", () => {
  async function testConnection(cookie: string): Promise<StoreConnectionTest> {
    const response = await callApi("/settings/fluentcart/test", jsonRequest("POST", {}, cookie));
    expect(response.status).toBe(200);
    return (await response.json()) as StoreConnectionTest;
  }

  it("reads one row of each list with the saved credentials over HTTP Basic", async () => {
    const { workspaceId, cookie } = await signedIn();
    await connectFluentCart(workspaceId);
    const calls = stubFluentCart();
    expect(await testConnection(cookie)).toEqual({ problem: null, licencesUnavailable: null });
    const paths: string[] = [];
    for (const call of calls) {
      paths.push(call.url.pathname);
      expect(call.url.origin).toBe(STORE_URL);
      expect(call.authorization).toBe(`Basic ${btoa(`${STORE_USERNAME}:${APPLICATION_PASSWORD}`)}`);
    }
    expect(paths).toEqual(["/wp-json/fluent-cart/v2/customers", "/wp-json/fluent-cart/v2/subscriptions", "/wp-json/fluent-cart/v2/licensing/licenses"]);
  });

  it("says what is wrong: unreachable, wrong password, missing permission, FluentCart missing", async () => {
    const { workspaceId, cookie } = await signedIn();
    await connectFluentCart(workspaceId);

    stubFluentCart({ customers: "unreachable" });
    expect((await testConnection(cookie)).problem).toBe("unreachable");
    stubFluentCart({ customers: 401 });
    expect((await testConnection(cookie)).problem).toBe("wrongPassword");
    stubFluentCart({ subscriptions: 403 });
    expect((await testConnection(cookie)).problem).toBe("missingPermission");
    stubFluentCart({ customers: 404 });
    expect((await testConnection(cookie)).problem).toBe("notInstalled");
    stubFluentCart({ customers: 500 });
    expect((await testConnection(cookie)).problem).toBe("unexpectedAnswer");
  });

  it("connects without FluentCart Pro, saying licences need it", async () => {
    const { workspaceId, cookie } = await signedIn();
    await connectFluentCart(workspaceId);
    stubFluentCart({ licences: 404 });
    expect(await testConnection(cookie)).toEqual({ problem: null, licencesUnavailable: "notSupported" });
  });

  it("asks to connect first", async () => {
    const { cookie } = await signedIn();
    const response = await callApi("/settings/fluentcart/test", jsonRequest("POST", {}, cookie));
    expect(response.status).toBe(409);
  });
});

describe("a customer's purchases", () => {
  async function connectedWithTom(roleId = "agent") {
    const { workspaceId, cookie } = await signedIn(roleId);
    await connectFluentCart(workspaceId);
    const customerId = await addCustomer(workspaceId, TOM_EMAIL);
    return { workspaceId, cookie, customerId };
  }

  it("reads totals, licences, subscriptions and the newest orders from FluentCart", async () => {
    const { cookie, customerId } = await connectedWithTom();
    stubFluentCart();
    const [store] = await readPurchases(cookie, customerId);
    expect(store).toMatchObject({ connector: "fluentcart", storeName: "shop.lumenplugins.com", storeUrl: STORE_URL, problem: null });
    expect(store.snapshot).toEqual({
      found: true,
      customerId: "7",
      adminUrl: WORDPRESS_URL,
      lifetimeValue: 46700,
      purchaseCount: 3,
      currency: "EUR",
      licences: [
        {
          id: "1",
          product: "Lumen Forms Pro",
          plan: "Business",
          status: "active",
          expiresAt: "2026-11-17T14:25:00.000Z",
          sitesUsed: 3,
          siteLimit: 3,
          keyEnding: "7F3A",
        },
        { id: "2", product: "Lumen Checkout", plan: "Agency", status: "active", expiresAt: null, sitesUsed: 5, siteLimit: null, keyEnding: "9Z8Y" },
      ],
      licencesUnavailable: null,
      subscriptions: [
        {
          id: "15",
          product: "Lumen Forms Pro - Business Annual",
          status: "active",
          amount: 19900,
          interval: "yearly",
          nextBillingAt: "2026-11-17T14:25:00.000Z",
        },
      ],
      orders: [
        {
          id: "42",
          invoiceNumber: "INV-042",
          createdAt: "2026-09-20T14:25:00.000Z",
          total: 19900,
          currency: "EUR",
          status: "completed",
          paymentStatus: "paid",
        },
        { id: "35", invoiceNumber: "INV-035", createdAt: "2026-02-05T11:30:00.000Z", total: 7900, currency: "EUR", status: "completed", paymentStatus: "paid" },
        {
          id: "28",
          invoiceNumber: "INV-028",
          createdAt: "2025-06-10T09:15:00.000Z",
          total: 18900,
          currency: "EUR",
          status: "refunded",
          paymentStatus: "refunded",
        },
      ],
    });
  });

  it("picks the customer whose email is exactly theirs, ignoring case, and reads their records by that customer's id", async () => {
    const { cookie, customerId } = await connectedWithTom();
    const calls = stubFluentCart();
    await readPurchases(cookie, customerId);
    const paths: string[] = [];
    for (const call of calls) {
      paths.push(call.url.pathname);
    }
    expect(paths).toContain("/wp-json/fluent-cart/v2/customers/7/orders");
    expect(paths).toContain("/wp-json/fluent-cart/v2/licensing/licenses");
    const licenceCall = calls.find((call) => call.url.pathname.endsWith("/licensing/licenses"));
    expect(licenceCall?.url.searchParams.get("search")).toBe(TOM_EMAIL);
    expect(licenceCall?.url.searchParams.getAll("with[]")).toEqual(["product", "productVariant"]);
    expect(paths).not.toContain("/wp-json/fluent-cart/v2/customers/12/orders");
    expect(calls[0].url.searchParams.get("search")).toBe(TOM_EMAIL);
  });

  it("says when the store has no customer with the email", async () => {
    const { workspaceId, cookie } = await connectedWithTom();
    const someoneElse = await addCustomer(workspaceId, "tom@shipbench.a");
    stubFluentCart();
    const [store] = await readPurchases(cookie, someoneElse);
    expect(store.snapshot).toMatchObject({ found: false, orders: [], licences: [], subscriptions: [] });
  });

  it("shows purchases without licences when FluentCart Pro isn't there, or the user can't read licences", async () => {
    const { cookie, customerId } = await connectedWithTom();
    stubFluentCart({ licences: 404 });
    const [withoutPro] = await readPurchases(cookie, customerId, true);
    expect(withoutPro.problem).toBeNull();
    expect(withoutPro.snapshot).toMatchObject({ found: true, licences: [], licencesUnavailable: "notSupported" });
    expect(withoutPro.snapshot?.orders).toHaveLength(3);

    stubFluentCart({ licences: 403 });
    const [withoutPermission] = await readPurchases(cookie, customerId, true);
    expect(withoutPermission.snapshot).toMatchObject({ licences: [], licencesUnavailable: "missingPermission" });
  });

  it("never returns the licence key or the application password", async () => {
    const { cookie, customerId } = await connectedWithTom();
    stubFluentCart();
    const logged = vi.spyOn(console, "error");
    const response = await callApi(`/customers/${customerId}/purchases`, withCookie(cookie));
    const text = await response.text();
    expect(text).not.toContain(TOM_LICENCE_KEY);
    expect(text).not.toContain("A1B2");
    expect(text).not.toContain("abcd");

    stubFluentCart({ customers: 401 });
    await callApi(`/customers/${customerId}/purchases?refresh=1`, withCookie(cookie));
    expect(logged).toHaveBeenCalled();
    expect(JSON.stringify(logged.mock.calls)).not.toContain("abcd");
    expect(JSON.stringify(logged.mock.calls)).not.toContain(TOM_EMAIL);
  });

  it("answers from the cache for ten minutes, and asks the store again on refresh", async () => {
    const { cookie, customerId } = await connectedWithTom();
    const calls = stubFluentCart();
    const [first] = await readPurchases(cookie, customerId);
    const callsForOneLookup = calls.length;
    expect(callsForOneLookup).toBe(5);

    const [cached] = await readPurchases(cookie, customerId);
    expect(calls).toHaveLength(callsForOneLookup);
    expect(cached.fetchedAt).toBe(first.fetchedAt);

    await readPurchases(cookie, customerId, true);
    expect(calls).toHaveLength(callsForOneLookup * 2);
  });

  it("asks the store again once the cache is ten minutes old, and shows the old answer with the problem when it can't", async () => {
    const { workspaceId } = await connectedWithTom();
    const now = new Date();
    stubFluentCart();
    const [fresh] = await purchasesForEmail(db, env.SETTINGS_ENCRYPTION_KEY, workspaceId, TOM_EMAIL, false, now);

    const calls = stubFluentCart({ customers: "unreachable" });
    const later = new Date(now.getTime() + 11 * MINUTE_MS);
    const [stale] = await purchasesForEmail(db, env.SETTINGS_ENCRYPTION_KEY, workspaceId, TOM_EMAIL, false, later);
    expect(calls).toHaveLength(1);
    expect(stale.problem).toBe("unreachable");
    expect(stale.snapshot).toEqual(fresh.snapshot);
    expect(stale.fetchedAt).toBe(fresh.fetchedAt);
  });

  it("says why when the store can't be read and nothing was read before", async () => {
    const { cookie, customerId } = await connectedWithTom();
    stubFluentCart({ customers: 401 });
    const [store] = await readPurchases(cookie, customerId);
    expect(store).toMatchObject({ snapshot: null, fetchedAt: null, problem: "wrongPassword" });
  });

  it("is an empty list when no store is connected", async () => {
    const { workspaceId, cookie } = await signedIn("agent");
    const customerId = await addCustomer(workspaceId, TOM_EMAIL);
    expect(await readPurchases(cookie, customerId)).toEqual([]);
  });

  it("needs workTickets, and never reads another workspace's customer", async () => {
    const { cookie: writerCookie, workspaceId } = await signedIn("writers");
    const customerId = await addCustomer(workspaceId, TOM_EMAIL);
    expect((await callApi(`/customers/${customerId}/purchases`, withCookie(writerCookie))).status).toBe(403);

    const theirs = await connectedWithTom();
    const { cookie } = await signedIn("agent");
    stubFluentCart();
    expect((await callApi(`/customers/${theirs.customerId}/purchases`, withCookie(cookie))).status).toBe(404);
  });

  it("forgets lookups a day old", async () => {
    const { workspaceId } = await connectedWithTom();
    stubFluentCart();
    await purchasesForEmail(db, env.SETTINGS_ENCRYPTION_KEY, workspaceId, TOM_EMAIL, false, new Date());
    await pruneOldRows(db, new Date(Date.now() + 25 * 60 * MINUTE_MS));
    expect(await db.select().from(storeLookups).where(eq(storeLookups.workspaceId, workspaceId))).toHaveLength(0);
  });
});

describe("FluentCart settings isolation", () => {
  it("never shows another workspace's connection", async () => {
    const theirs = await signedIn();
    await connectFluentCart(theirs.workspaceId);
    const { cookie } = await signedIn();
    const mine = (await (await callApi("/settings/fluentcart", withCookie(cookie))).json()) as FluentCartSettings;
    expect(mine.connected).toBe(false);
  });
});

describe("the MCP tool get_customer_purchases", () => {
  async function apiKeyFor(cookie: string): Promise<string> {
    const created = await callApi("/api-keys", jsonRequest("POST", { name: "Agent" }, cookie));
    return ((await created.json()) as { secret: string }).secret;
  }

  it("returns the same snapshot by customer id or by email, and is listed as read-only", async () => {
    const { workspaceId, cookie } = await signedIn("admin");
    await connectFluentCart(workspaceId);
    const customerId = await addCustomer(workspaceId, TOM_EMAIL);
    const secret = await apiKeyFor(cookie);
    stubFluentCart();

    const byId = await callTool(secret, "get_customer_purchases", { customerId });
    expect(byId.isError).toBe(false);
    const answer = byId.value as unknown as { email: string; stores: StorePurchases[] };
    expect(answer.email).toBe(TOM_EMAIL);
    expect(answer.stores[0].snapshot?.licences[0]).toMatchObject({ product: "Lumen Forms Pro", keyEnding: "7F3A" });
    expect(byId.text).not.toContain(TOM_LICENCE_KEY);

    const byEmail = await callTool(secret, "get_customer_purchases", { email: "TOM@shipbench.ai" });
    expect((byEmail.value as unknown as { stores: StorePurchases[] }).stores[0].snapshot).toEqual(answer.stores[0].snapshot);

    const listed = await mcpCall(secret, "tools/list");
    const tools = ((await listed.json()) as { result: { tools: { name: string; annotations?: { readOnlyHint?: boolean } }[] } }).result.tools;
    const tool = tools.find((candidate) => candidate.name === "get_customer_purchases");
    expect(tool?.annotations?.readOnlyHint).toBe(true);
  });

  it("refuses another workspace's customer and a call with neither id nor email", async () => {
    const theirs = await signedIn("admin");
    const theirCustomer = await addCustomer(theirs.workspaceId, TOM_EMAIL);
    const { cookie } = await signedIn("admin");
    const secret = await apiKeyFor(cookie);
    expect((await callTool(secret, "get_customer_purchases", { customerId: theirCustomer })).isError).toBe(true);
    expect((await callTool(secret, "get_customer_purchases", {})).isError).toBe(true);
  });
});
