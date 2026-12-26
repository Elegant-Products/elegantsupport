import { and, eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readLicenceEvent } from "../src/shared/licence-events";
import type { Id, StoreLicenceKey, StoreLicenceSite, TicketChannel } from "../src/shared/types";
import { customers, storeLookups, tickets, widgetVisitors } from "../src/worker/db/schema";
import { newId } from "../src/worker/lib/ids";
import { addCustomer, connectFluentCart, stubFluentCart, TOM_EMAIL, TOM_LICENCE_KEY, type StoreBehaviour } from "./support/fluentcart-world";
import { getTicket } from "./support/inbox-world";
import { addAgent, addTicket, addWorkspace, callApi, db, jsonRequest, signInAs, withCookie } from "./support/world";

afterEach(() => {
  vi.restoreAllMocks();
});

const TOM_LICENCE = "1";
const SOMEONE_ELSES_LICENCE = "3";

/** A ticket from Tom, who bought two licences in the connected store. */
async function tomsTicket(options: { roleId?: string; channel?: TicketChannel } = {}) {
  const workspaceId = await addWorkspace("Lumen Plugins");
  const me = await addAgent(workspaceId, { roleId: options.roleId ?? "agent" });
  await connectFluentCart(workspaceId);
  const customerId = await addCustomer(workspaceId, TOM_EMAIL);
  const ticketId = await addTicket(workspaceId);
  await db
    .update(tickets)
    .set({ customerId, channel: options.channel ?? "email" })
    .where(eq(tickets.id, ticketId));
  return { workspaceId, ticketId, cookie: await signInAs(me) };
}

function licencePath(ticketId: Id, licenceId: string): string {
  return `/tickets/${ticketId}/stores/fluentcart/licences/${licenceId}`;
}

function copyKey(cookie: string, ticketId: Id, licenceId = TOM_LICENCE): Promise<Response> {
  return callApi(`${licencePath(ticketId, licenceId)}/copy-key`, jsonRequest("POST", {}, cookie));
}

function readSites(cookie: string, ticketId: Id, licenceId = TOM_LICENCE): Promise<Response> {
  return callApi(`${licencePath(ticketId, licenceId)}/sites`, withCookie(cookie));
}

describe("copying a licence key", () => {
  it("gives the whole key and records who copied it, without the key", async () => {
    const { cookie, ticketId } = await tomsTicket();
    stubFluentCart();
    const response = await copyKey(cookie, ticketId);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(((await response.json()) as StoreLicenceKey).key).toBe(TOM_LICENCE_KEY);

    const ticket = await getTicket(cookie, ticketId);
    const events = ticket.messages.filter((message) => message.event === "licenceKeyCopied");
    expect(events).toHaveLength(1);
    expect(readLicenceEvent(events[0].eventDetail)).toEqual({ licence: "Lumen Forms Pro Business", keyEnding: "7F3A" });
    expect(JSON.stringify(ticket)).not.toContain(TOM_LICENCE_KEY);
  });

  it("never logs or caches the key", async () => {
    const { cookie, ticketId } = await tomsTicket();
    stubFluentCart();
    const logged = [vi.spyOn(console, "log"), vi.spyOn(console, "error"), vi.spyOn(console, "warn")];
    await copyKey(cookie, ticketId);
    for (const log of logged) {
      expect(JSON.stringify(log.mock.calls)).not.toContain(TOM_LICENCE_KEY);
    }
    expect(JSON.stringify(await db.select().from(storeLookups))).not.toContain(TOM_LICENCE_KEY);
  });

  it("refuses an API key", async () => {
    const { cookie, ticketId } = await tomsTicket({ roleId: "admin" });
    const created = await callApi("/api-keys", jsonRequest("POST", { name: "Script" }, cookie));
    const { secret } = (await created.json()) as { secret: string };
    const calls = stubFluentCart();
    const response = await callApi(`${licencePath(ticketId, TOM_LICENCE)}/copy-key`, { method: "POST", headers: { Authorization: `Bearer ${secret}` } });
    expect(response.status).toBe(403);
    expect(calls).toHaveLength(0);
  });

  it("refuses a ticket in Trash and records nothing when the store doesn't answer", async () => {
    const { cookie, ticketId } = await tomsTicket();
    stubFluentCart({ customers: "unreachable" });
    expect((await copyKey(cookie, ticketId)).status).toBe(424);
    expect((await getTicket(cookie, ticketId)).messages.filter((message) => message.kind === "event")).toHaveLength(0);

    await db.update(tickets).set({ trashedAt: new Date().toISOString() }).where(eq(tickets.id, ticketId));
    stubFluentCart();
    expect((await copyKey(cookie, ticketId)).status).toBe(409);
  });
});

describe("whose licence it is", () => {
  const strangers: [string, string][] = [
    ["another customer's licence", SOMEONE_ELSES_LICENCE],
    ["a licence that isn't there", "999"],
    ["an id that isn't a number", "..%2F..%2Fcustomers"],
  ];

  for (const [what, licenceId] of strangers) {
    it(`is a 404 for ${what}`, async () => {
      const { cookie, ticketId } = await tomsTicket();
      stubFluentCart();
      expect((await copyKey(cookie, ticketId, licenceId)).status).toBe(404);
      expect((await readSites(cookie, ticketId, licenceId)).status).toBe(404);
    });
  }

  it("is a 404 for another workspace's ticket", async () => {
    const mine = await tomsTicket();
    const theirs = await tomsTicket();
    const calls = stubFluentCart();
    expect((await copyKey(mine.cookie, theirs.ticketId)).status).toBe(404);
    expect((await readSites(mine.cookie, theirs.ticketId)).status).toBe(404);
    expect(calls).toHaveLength(0);
  });

  it("is a 404 once the ticket's customer has another email", async () => {
    const { cookie, workspaceId, ticketId } = await tomsTicket();
    await db
      .update(customers)
      .set({ email: "someone@divicake.com" })
      .where(and(eq(customers.workspaceId, workspaceId), eq(customers.email, TOM_EMAIL)));
    stubFluentCart();
    expect((await copyKey(cookie, ticketId)).status).toBe(404);
  });
});

describe("a licence's sites", () => {
  it("lists them, marking local ones", async () => {
    const { cookie, ticketId } = await tomsTicket();
    stubFluentCart();
    const sites = (await (await readSites(cookie, ticketId)).json()) as StoreLicenceSite[];
    expect(sites).toEqual([
      { id: "91", address: "shipbench.ai", isLocal: false },
      { id: "92", address: "shipbench.test", isLocal: true },
    ]);
  });

  it("says why the store refused", async () => {
    const { cookie, ticketId } = await tomsTicket();
    const behaviour: StoreBehaviour = { licences: 403 };
    stubFluentCart(behaviour);
    const response = await readSites(cookie, ticketId);
    expect(response.status).toBe(424);
    expect(((await response.json()) as { message: string }).message).toContain("isn't allowed");
  });
});

describe("whether the customer's email is confirmed", () => {
  async function startedByVisitor(workspaceId: Id, ticketId: Id, verifiedEmail: string | null): Promise<void> {
    const visitorId = newId("wv");
    const now = new Date().toISOString();
    await db
      .insert(widgetVisitors)
      .values({ id: visitorId, workspaceId, tokenHash: visitorId, verifiedEmail, createdAt: now, lastSeenAt: now, expiresAt: now });
    await db.update(tickets).set({ widgetVisitorId: visitorId }).where(eq(tickets.id, ticketId));
  }

  it("is for an emailed ticket", async () => {
    const { cookie, ticketId } = await tomsTicket({ channel: "email" });
    expect((await getTicket(cookie, ticketId)).customerEmailConfirmed).toBe(true);
  });

  it("isn't for a chat or form where an address was only typed", async () => {
    for (const channel of ["chat", "widget"] as const) {
      const { cookie, workspaceId, ticketId } = await tomsTicket({ channel });
      expect((await getTicket(cookie, ticketId)).customerEmailConfirmed).toBe(false);
      await startedByVisitor(workspaceId, ticketId, null);
      expect((await getTicket(cookie, ticketId)).customerEmailConfirmed).toBe(false);
    }
  });

  it("is once the visitor confirmed that same address", async () => {
    const { cookie, workspaceId, ticketId } = await tomsTicket({ channel: "chat" });
    await startedByVisitor(workspaceId, ticketId, "someone@divicake.com");
    expect((await getTicket(cookie, ticketId)).customerEmailConfirmed).toBe(false);
    await startedByVisitor(workspaceId, ticketId, TOM_EMAIL);
    expect((await getTicket(cookie, ticketId)).customerEmailConfirmed).toBe(true);
  });
});
