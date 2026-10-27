import { and, eq } from "drizzle-orm";
import type { Id, Ticket } from "../../src/shared/types";
import { attachments, mailboxes, savedReplies, tickets } from "../../src/worker/db/schema";
import { newId } from "../../src/worker/lib/ids";
import { addAgent, addWorkspace, callApi, db, jsonRequest, signInAs, withCookie, type TestAgent } from "./world";

/** Test data and calls for the inbox, Trash and search tests, on top of world.ts. */

const NOW = new Date().toISOString();

export interface SignedIn {
  workspaceId: Id;
  me: TestAgent;
  cookie: string;
}

/** A new workspace and an agent of the given role, signed in. */
export async function signedInAs(roleId = "agent"): Promise<SignedIn> {
  const workspaceId = await addWorkspace();
  const me = await addAgent(workspaceId, { roleId });
  const cookie = await signInAs(me);
  return { workspaceId, me, cookie };
}

/** A file uploaded but not sent with a message yet. */
export async function addUpload(workspaceId: Id, fileName = "screenshot.png"): Promise<Id> {
  const attachmentId = newId("at");
  await db.insert(attachments).values({
    id: attachmentId,
    workspaceId,
    messageId: null,
    fileName,
    sizeBytes: 1200,
    contentType: "image/png",
    width: 10,
    height: 10,
    storageKey: `${workspaceId}/${attachmentId}`,
    createdAt: NOW,
  });
  return attachmentId;
}

export async function addSavedReply(workspaceId: Id, name = "Refund policy", body = "We refund within 30 days."): Promise<Id> {
  const savedReplyId = newId("sr");
  await db.insert(savedReplies).values({ id: savedReplyId, workspaceId, name, body, usageCount: 0, createdAt: NOW, trashedAt: null });
  return savedReplyId;
}

/** Gives the second ticket the first one's customer, for merging. */
export async function sameCustomer(ticketId: Id, otherTicketId: Id): Promise<void> {
  const [ticket] = await db.select({ customerId: tickets.customerId }).from(tickets).where(eq(tickets.id, ticketId));
  await db.update(tickets).set({ customerId: ticket.customerId }).where(eq(tickets.id, otherTicketId));
}

export async function ticketRow(ticketId: Id) {
  const [row] = await db.select().from(tickets).where(eq(tickets.id, ticketId));
  return row;
}

export async function setTicket(workspaceId: Id, ticketId: Id, values: Partial<typeof tickets.$inferInsert>): Promise<void> {
  await db
    .update(tickets)
    .set(values)
    .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId)));
}

export async function getTicket(cookie: string, ticketId: Id): Promise<Ticket> {
  const response = await callApi(`/tickets/${ticketId}`, withCookie(cookie));
  return (await response.json()) as Ticket;
}

export function post(path: string, body: unknown, cookie: string): Promise<Response> {
  return callApi(path, jsonRequest("POST", body, cookie));
}

export async function messageOf(response: Response): Promise<string> {
  const body = (await response.json()) as { message: string };
  return body.message;
}

export async function addMailbox(workspaceId: Id): Promise<Id> {
  const mailboxId = newId("mb");
  await db.insert(mailboxes).values({
    id: mailboxId,
    workspaceId,
    name: "Support",
    supportAddress: "support@example.com",
    forwardingAddress: `${mailboxId}@inbound.example.com`,
    forwardingVerified: true,
    supportAddressConfirmed: false,
    outboundStatus: "verified",
    createdAt: NOW,
  });
  return mailboxId;
}

/**
 * A request without a body, as the dashboard sends one: the browser marks it
 * same-origin, which is what lets it past the CSRF check without a JSON content type.
 */
export function sendWithoutBody(method: "PUT" | "POST" | "DELETE", path: string, cookie: string): Promise<Response> {
  return callApi(path, { method, headers: { Cookie: cookie, "Sec-Fetch-Site": "same-origin" } });
}
