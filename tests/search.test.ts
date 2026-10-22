import { describe, expect, it } from "vitest";
import type { SearchResults } from "../src/shared/types";
import { addSavedReply, setTicket, signedInAs } from "./support/inbox-world";
import { addTicket, addWorkspace, callApi, withCookie } from "./support/world";

async function getJson<Result>(cookie: string, path: string): Promise<Result> {
  const response = await callApi(path, withCookie(cookie));
  expect(response.status).toBe(200);
  return (await response.json()) as Result;
}

describe("search", () => {
  it("finds tickets, messages, customers and saved replies, ignoring case and Trash", async () => {
    const { workspaceId, cookie } = await signedInAs();
    const ticketId = await addTicket(workspaceId, { subject: "Stripe webhook fails", body: "The Stripe webhook returns a 400" });
    const trashed = await addTicket(workspaceId, { subject: "Stripe in Trash" });
    await setTicket(workspaceId, trashed, { trashedAt: new Date().toISOString() });
    await addSavedReply(workspaceId, "Stripe keys", "Check your Stripe keys.");

    const results = await getJson<SearchResults>(cookie, "/search?q=STRIPE");
    expect(results.tickets.map((hit) => hit.id)).toEqual([ticketId]);
    expect(results.tickets[0].excerpt).toBe("The Stripe webhook returns a 400");
    expect(results.messages.map((hit) => hit.ticketId)).toEqual([ticketId]);
    expect(results.savedReplies.map((hit) => hit.title)).toEqual(["Stripe keys"]);

    const byCustomer = await getJson<SearchResults>(cookie, "/search?q=marco");
    expect(byCustomer.customers.map((hit) => hit.title)).toContain("Marco Rossi");
  });

  it("needs at least 2 characters", async () => {
    const { workspaceId, cookie } = await signedInAs();
    await addTicket(workspaceId, { subject: "a" });
    const results = await getJson<SearchResults>(cookie, "/search?q=a");
    expect(results.tickets).toEqual([]);
  });

  it("never finds another workspace's records", async () => {
    await addTicket(await addWorkspace("Another company"), { subject: "Secret roadmap" });
    const { cookie } = await signedInAs();
    const results = await getJson<SearchResults>(cookie, "/search?q=secret");
    expect(results.tickets).toEqual([]);
    expect(results.messages).toEqual([]);
  });
});
