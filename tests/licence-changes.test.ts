import { and, eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readLicenceEvent } from "../src/shared/licence-events";
import { extensionStart, isAllowedExtension, latestExtension } from "../src/shared/licence-extension";
import type { FluentCartSettings, Id, Message } from "../src/shared/types";
import { tickets } from "../src/worker/db/schema";
import {
  addCustomer,
  APPLICATION_PASSWORD,
  connectFluentCart,
  STORE_URL,
  STORE_USERNAME,
  stubFluentCart,
  TOM_EMAIL,
  type StoreBehaviour,
  type StoreCall,
} from "./support/fluentcart-world";
import { getTicket, post } from "./support/inbox-world";
import { addAgent, addTicket, addWorkspace, callApi, db, jsonRequest, signInAs } from "./support/world";

afterEach(() => {
  vi.restoreAllMocks();
});

const TOM_LICENCE = "1";
const SOMEONE_ELSES_LICENCE = "3";
const DAY = 24 * 60 * 60 * 1000;

function putSetting(cookie: string, allowed: boolean): Promise<Response> {
  return callApi("/settings/fluentcart/licence-actions", jsonRequest("PUT", { allowed }, cookie));
}

/** A ticket from Tom, who bought two licences, in a workspace that lets its team change them. */
async function tomsTicket(options: { roleId?: string; allowed?: boolean } = {}) {
  const workspaceId = await addWorkspace("Lumen Plugins");
  await connectFluentCart(workspaceId);
  const ownerCookie = await signInAs(await addAgent(workspaceId, { roleId: "owner" }));
  expect((await putSetting(ownerCookie, options.allowed ?? true)).status).toBe(200);
  const customerId = await addCustomer(workspaceId, TOM_EMAIL);
  const ticketId = await addTicket(workspaceId);
  await db
    .update(tickets)
    .set({ customerId })
    .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId)));
  const cookie = await signInAs(await addAgent(workspaceId, { roleId: options.roleId ?? "admin" }));
  return { workspaceId, ticketId, cookie };
}

function licencePath(ticketId: Id, licenceId = TOM_LICENCE): string {
  return `/tickets/${ticketId}/stores/fluentcart/licences/${licenceId}`;
}

function changesSent(calls: StoreCall[]): { path: string; body: unknown }[] {
  const changes = calls.filter((call) => call.method !== "GET");
  return changes.map((call) => ({ path: call.url.pathname.replace("/wp-json/fluent-cart/v2", ""), body: call.body }));
}

async function licenceEvents(cookie: string, ticketId: Id): Promise<Message[]> {
  const ticket = await getTicket(cookie, ticketId);
  return ticket.messages.filter((message) => message.event?.startsWith("licence"));
}

/** A day the licence can be extended to, whatever today is. */
function soon(): string {
  return new Date(Date.now() + 7 * DAY).toISOString();
}

/** Every change, with an input the server accepts. */
function everyChange(cookie: string, ticketId: Id, licenceId = TOM_LICENCE): Promise<Response>[] {
  const path = licencePath(ticketId, licenceId);
  return [post(`${path}/remove-site`, { siteId: "91" }, cookie), post(`${path}/extend`, { expiresAt: soon() }, cookie), post(`${path}/new-key`, {}, cookie)];
}

async function statusesOf(responses: Promise<Response>[]): Promise<number[]> {
  const statuses: number[] = [];
  for (const response of responses) {
    statuses.push((await response).status);
  }
  return statuses;
}

describe("changing a licence", () => {
  it("removes a site and records which one", async () => {
    const { cookie, ticketId } = await tomsTicket();
    const calls = stubFluentCart();
    expect((await post(`${licencePath(ticketId)}/remove-site`, { siteId: "91" }, cookie)).status).toBe(204);
    expect(changesSent(calls)).toEqual([{ path: "/licensing/licenses/1/deactivate_site", body: { activation_id: "91" } }]);
    const [event] = await licenceEvents(cookie, ticketId);
    expect(event.event).toBe("licenceSiteRemoved");
    expect(readLicenceEvent(event.eventDetail)).toEqual({ licence: "Lumen Forms Pro Business", keyEnding: "7F3A", site: "shipbench.ai" });
  });

  it("doesn't remove a site that isn't the licence's", async () => {
    const { cookie, ticketId } = await tomsTicket();
    const calls = stubFluentCart();
    expect((await post(`${licencePath(ticketId)}/remove-site`, { siteId: "777" }, cookie)).status).toBe(404);
    expect(changesSent(calls)).toEqual([]);
  });

  it("makes a new key and records the old one's ending", async () => {
    const { cookie, ticketId } = await tomsTicket();
    const calls = stubFluentCart();
    expect((await post(`${licencePath(ticketId)}/new-key`, {}, cookie)).status).toBe(204);
    expect(changesSent(calls)).toEqual([{ path: "/licensing/licenses/1/regenerate-key", body: {} }]);
    const [event] = await licenceEvents(cookie, ticketId);
    expect(event.event).toBe("licenceKeyReplaced");
    expect(readLicenceEvent(event.eventDetail).keyEnding).toBe("7F3A");
  });

  it("extends, sending the store's time format, and records both dates", async () => {
    const { cookie, ticketId } = await tomsTicket();
    stubFluentCart();
    const purchases = await callApi(`/customers/${(await getTicket(cookie, ticketId)).customerId}/purchases`, { headers: { Cookie: cookie } });
    const [store] = (await purchases.json()) as { snapshot: { licences: { id: string; expiresAt: string }[] } }[];
    const oldExpiry = store.snapshot.licences.find((licence) => licence.id === TOM_LICENCE)?.expiresAt ?? "";
    const newExpiry = new Date(extensionStart(oldExpiry, new Date()).getTime() + 30 * DAY);
    newExpiry.setUTCMilliseconds(0);

    vi.restoreAllMocks();
    const calls = stubFluentCart();
    expect((await post(`${licencePath(ticketId)}/extend`, { expiresAt: newExpiry.toISOString() }, cookie)).status).toBe(204);
    const storeTime = newExpiry.toISOString().slice(0, 19).replace("T", " ");
    expect(changesSent(calls)).toEqual([{ path: "/licensing/licenses/1/extend-validity", body: { expiration_date: storeTime } }]);
    const [event] = await licenceEvents(cookie, ticketId);
    expect(event.event).toBe("licenceExtended");
    expect(readLicenceEvent(event.eventDetail)).toMatchObject({ oldExpiry, newExpiry: newExpiry.toISOString() });
  });

  it("refuses an earlier date, one years away, and one that isn't a date", async () => {
    const { cookie, ticketId } = await tomsTicket();
    const calls = stubFluentCart();
    for (const expiresAt of ["2020-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z", "lifetime"]) {
      expect((await post(`${licencePath(ticketId)}/extend`, { expiresAt }, cookie)).status).toBeGreaterThanOrEqual(400);
    }
    expect(changesSent(calls)).toEqual([]);
  });
});

describe("how far a licence can be extended", () => {
  const now = new Date("2026-12-26T10:00:00Z");

  it("counts from the expiry date, or from now once that has passed", () => {
    expect(extensionStart("2027-03-01T00:00:00Z", now).toISOString()).toBe("2027-03-01T00:00:00.000Z");
    expect(extensionStart("2026-01-01T00:00:00Z", now)).toEqual(now);
  });

  it("is later than the start and at most a year on", () => {
    const start = new Date("2027-03-01T00:00:00Z");
    expect(isAllowedExtension(start, start)).toBe(false);
    expect(isAllowedExtension(latestExtension(start), start)).toBe(true);
    expect(isAllowedExtension(new Date("2028-03-05T00:00:00Z"), start)).toBe(false);
  });
});

describe("who can change a licence", () => {
  it("not an agent without the permission", async () => {
    const { cookie, ticketId } = await tomsTicket({ roleId: "agent" });
    const calls = stubFluentCart();
    expect(await statusesOf(everyChange(cookie, ticketId))).toEqual([403, 403, 403]);
    expect(calls).toHaveLength(0);
  });

  it("nobody while the setting is off, though a key can still be copied", async () => {
    const { cookie, ticketId } = await tomsTicket({ allowed: false });
    const calls = stubFluentCart();
    expect(await statusesOf(everyChange(cookie, ticketId))).toEqual([403, 403, 403]);
    expect(changesSent(calls)).toEqual([]);
    expect((await post(`${licencePath(ticketId)}/copy-key`, {}, cookie)).status).toBe(200);
  });

  it("not an API key", async () => {
    const { cookie, ticketId } = await tomsTicket();
    const { secret } = (await (await post("/api-keys", { name: "Script" }, cookie)).json()) as { secret: string };
    const calls = stubFluentCart();
    const response = await callApi(`${licencePath(ticketId)}/new-key`, { method: "POST", headers: { Authorization: `Bearer ${secret}` } });
    expect(response.status).toBe(403);
    expect(calls).toHaveLength(0);
  });

  it("nobody for another customer's licence or another workspace's ticket", async () => {
    const mine = await tomsTicket();
    const theirs = await tomsTicket();
    const calls = stubFluentCart();
    expect(await statusesOf(everyChange(mine.cookie, mine.ticketId, SOMEONE_ELSES_LICENCE))).toEqual([404, 404, 404]);
    expect(await statusesOf(everyChange(mine.cookie, theirs.ticketId))).toEqual([404, 404, 404]);
    expect(changesSent(calls)).toEqual([]);
  });
});

describe("a change the store didn't make", () => {
  const failures: [NonNullable<StoreBehaviour["licenceChanges"]>, string][] = [
    [403, "can't manage licences"],
    ["unreachable", "may have gone through"],
    [500, "Check the licence"],
  ];

  for (const [licenceChanges, message] of failures) {
    it(`is asked once, says why and isn't recorded (${licenceChanges})`, async () => {
      const { cookie, ticketId } = await tomsTicket();
      const calls = stubFluentCart({ licenceChanges });
      const response = await post(`${licencePath(ticketId)}/new-key`, {}, cookie);
      expect(response.status).toBe(424);
      expect(((await response.json()) as { message: string }).message).toContain(message);
      expect(changesSent(calls)).toHaveLength(1);
      expect(await licenceEvents(cookie, ticketId)).toEqual([]);
    });
  }
});

describe("the setting", () => {
  it("needs Manage settings and a connected store", async () => {
    const { cookie } = await tomsTicket({ roleId: "agent" });
    expect((await putSetting(cookie, true)).status).toBe(403);
    const unconnected = await signInAs(await addAgent(await addWorkspace("Divi Gallery"), { roleId: "owner" }));
    expect((await putSetting(unconnected, true)).status).toBe(409);
  });

  it("survives reconnecting to the same store and turns off for another one", async () => {
    const { cookie } = await tomsTicket();
    const save = async (storeUrl: string) => {
      const input = { storeUrl, username: STORE_USERNAME, applicationPassword: APPLICATION_PASSWORD };
      const response = await callApi("/settings/fluentcart", jsonRequest("PUT", input, cookie));
      return (await response.json()) as FluentCartSettings;
    };
    expect((await save(STORE_URL)).licenceActions).toBe(true);
    expect((await save("https://other-shop.example.com")).licenceActions).toBe(false);
  });
});
