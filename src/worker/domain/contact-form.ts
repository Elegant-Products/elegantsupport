import { and, asc, eq, sql } from "drizzle-orm";
import type { Id, TicketChannel, TicketStatus } from "../../shared/types";
import { runTogether, type Db } from "../db/client";
import { customers, mailboxes, messages, tickets } from "../db/schema";
import { RequestError } from "../lib/errors";
import { newId } from "../lib/ids";
import { isoTime } from "../lib/time";

/**
 * A customer's message from the help centre's contact form: a new ticket on
 * the "widget" channel, from a new or returning customer, in the workspace's
 * first mailbox. The website widget's own contact form will post the same.
 */

export interface ContactFormInput {
  /** Empty when the form doesn't ask for it. */
  name: string;
  email: string;
  /** Empty when the form doesn't ask for it; the message's first line stands in. */
  subject: string;
  message: string;
}

export interface ReceivedContactForm {
  ticket: { id: Id; number: number; subject: string; status: TicketStatus; channel: TicketChannel };
  customer: { id: Id; name: string; email: string };
  /** The address wrote in for the first time, so the customer was just created. */
  newCustomer: boolean;
}

const SUBJECT_FROM_MESSAGE_LENGTH = 80;
/** The first ticket of a workspace is #1001, like the demo's. */
const FIRST_TICKET_NUMBER = 1001;

/** The message's first line, cut at a word, when the form doesn't ask for a subject. */
function subjectFrom(input: ContactFormInput): string {
  if (input.subject !== "") {
    return input.subject;
  }
  const firstLine = input.message.split("\n")[0].trim();
  if (firstLine.length <= SUBJECT_FROM_MESSAGE_LENGTH) {
    return firstLine;
  }
  const cut = firstLine.slice(0, SUBJECT_FROM_MESSAGE_LENGTH);
  return `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

/** Without a name, the customer goes by the start of their address, like "marco" for marco@example.com. */
function nameFrom(input: ContactFormInput): string {
  if (input.name !== "") {
    return input.name;
  }
  return input.email.split("@")[0];
}

/** Where the ticket lands: the workspace's first mailbox. A workspace without one can't take messages yet. */
async function findMailbox(db: Db, workspaceId: Id): Promise<Id> {
  const mailbox = await db.query.mailboxes.findFirst({
    where: eq(mailboxes.workspaceId, workspaceId),
    orderBy: [asc(mailboxes.createdAt), asc(mailboxes.id)],
  });
  if (!mailbox) {
    throw new RequestError(409, "This workspace has no mailbox yet, so it can't take messages.");
  }
  return mailbox.id;
}

interface FoundCustomer {
  id: Id;
  name: string;
  isNew: boolean;
}

/** The customer with this address, or a new one. Addresses are stored lower-case. */
async function findOrCreateCustomer(db: Db, workspaceId: Id, input: ContactFormInput, now: Date): Promise<FoundCustomer> {
  const email = input.email.toLowerCase();
  const existing = await db.query.customers.findFirst({ where: and(eq(customers.workspaceId, workspaceId), eq(customers.email, email)) });
  if (existing) {
    return { id: existing.id, name: existing.name, isNew: false };
  }
  const id = newId("cu");
  await db
    .insert(customers)
    .values({ id, workspaceId, name: nameFrom(input), email, company: null, licence: null, createdAt: isoTime(now), lastSeenAt: null, trashedAt: null })
    .onConflictDoNothing();
  // Two messages from a new address at once: the first one created the customer.
  const created = await db.query.customers.findFirst({ where: and(eq(customers.workspaceId, workspaceId), eq(customers.email, email)) });
  if (!created) {
    throw new Error("The customer couldn't be saved.");
  }
  return { id: created.id, name: created.name, isNew: created.id === id };
}

/** Creates the ticket and its first message together. Its number is one more than the workspace's highest, worked out in the same statement. */
export async function receiveContactForm(db: Db, workspaceId: Id, input: ContactFormInput, now: Date): Promise<ReceivedContactForm> {
  const mailboxId = await findMailbox(db, workspaceId);
  const customer = await findOrCreateCustomer(db, workspaceId, input, now);
  const ticketId = newId("tk");
  const createdAt = isoTime(now);
  const nextNumber = sql<number>`(SELECT COALESCE(MAX(${tickets.number}) + 1, ${FIRST_TICKET_NUMBER}) FROM ${tickets} WHERE ${tickets.workspaceId} = ${workspaceId})`;

  await runTogether(db, [
    db.insert(tickets).values({
      id: ticketId,
      workspaceId,
      number: nextNumber,
      subject: subjectFrom(input),
      status: "open",
      priority: "normal",
      assigneeKind: "none",
      assigneeAgentId: null,
      mailboxId,
      channel: "widget",
      customerId: customer.id,
      preview: input.message.split("\n")[0].trim(),
      lastMessageAt: createdAt,
      messageCount: 1,
      unread: true,
      chatStatus: null,
      chatCustomerOnline: false,
      chatWaitingSince: null,
      chatCustomerTyping: false,
      snoozedUntil: null,
      mergedIntoTicketId: null,
      createdAt,
      trashedAt: null,
    }),
    db.insert(messages).values({
      id: newId("msg"),
      workspaceId,
      ticketId,
      kind: "customer",
      authorId: customer.id,
      authorName: customer.name,
      body: input.message,
      event: null,
      eventTicketId: null,
      eventDetail: null,
      ratingScore: null,
      ratingComment: null,
      signature: null,
      createdAt,
    }),
  ]);
  const ticket = await db.query.tickets.findFirst({ where: and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId)) });
  if (!ticket) {
    throw new Error("The ticket couldn't be saved.");
  }
  return {
    ticket: { id: ticket.id, number: ticket.number, subject: ticket.subject, status: ticket.status, channel: ticket.channel },
    customer: { id: customer.id, name: customer.name, email: input.email.toLowerCase() },
    newCustomer: customer.isNew,
  };
}
