import { and, eq, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import type { ConversationRecipient, Id, NewConversationInput, Ticket } from "../../shared/types";
import { runTogether, type Db, type Statement } from "../db/client";
import { customers, mailboxes, tickets, ticketTags } from "../db/schema";
import { sendReplyEmail } from "../hooks/email";
import { emitWebhookEvent } from "../hooks/automations";
import { publishLiveEvent } from "../hooks/realtime";
import type { SignedInMember } from "../env";
import { notFound, RequestError } from "../lib/errors";
import { newId } from "../lib/ids";
import { isoTime } from "../lib/time";
import { checkHasContent, signatureFor } from "./replies";
import { emitConversationEvent, tellNewAssignee } from "./ticket-effects";
import { getFullTicket, getTicketSummary } from "./ticket-records";
import { statusColumns } from "./ticket-status";
import { checkAssignee, checkTags } from "./tickets";
import { addThreadMessage, findUploadedFiles } from "./thread";

/** An agent starting an email conversation: find or create the customer, then the ticket and its first message, which is emailed. */

/**
 * The number the workspace's next ticket gets: one past the highest so far, Trash
 * included. Worked out inside the INSERT, so two tickets created at once can't take
 * the same number. Every new ticket uses this.
 */
export function nextTicketNumber(workspaceId: Id): SQL<number> {
  return sql<number>`(SELECT COALESCE(MAX(${tickets.number}), 0) + 1 FROM ${tickets} WHERE ${tickets.workspaceId} = ${workspaceId})`;
}

interface Recipient {
  id: Id;
  name: string;
  email: string;
  /** Not saved yet: the address is new to the workspace. */
  isNew: boolean;
}

const emailAddress = z.email();

function checkCustomerNotTrashed(customer: { name: string; trashedAt: string | null }): void {
  if (customer.trashedAt !== null) {
    throw new RequestError(409, `${customer.name} is in Trash. Restore them from Trash first.`);
  }
}

/** The customer behind an email address: the one who already has it, or a new one who goes by their address until they reply. */
async function customerForEmail(db: Db, workspaceId: Id, rawEmail: string): Promise<Recipient> {
  const email = rawEmail.trim();
  if (!emailAddress.safeParse(email).success) {
    throw new RequestError(422, `“${email}” isn't an email address. Check it and try again.`);
  }
  const lowerEmail = email.toLowerCase();
  const existing = await db.query.customers.findFirst({ where: and(eq(customers.workspaceId, workspaceId), eq(customers.email, lowerEmail)) });
  if (existing) {
    checkCustomerNotTrashed(existing);
    return { id: existing.id, name: existing.name, email: existing.email, isNew: false };
  }
  return { id: newId("cu"), name: email, email: lowerEmail, isNew: true };
}

async function recipientFor(db: Db, workspaceId: Id, to: ConversationRecipient): Promise<Recipient> {
  if (to.kind === "email") {
    return customerForEmail(db, workspaceId, to.email);
  }
  const customer = await db.query.customers.findFirst({ where: and(eq(customers.workspaceId, workspaceId), eq(customers.id, to.customerId)) });
  if (!customer) {
    throw notFound("customer");
  }
  checkCustomerNotTrashed(customer);
  return { id: customer.id, name: customer.name, email: customer.email, isNew: false };
}

async function checkInput(db: Db, workspaceId: Id, input: NewConversationInput): Promise<void> {
  if (input.subject.trim() === "") {
    throw new RequestError(422, "Add a subject before sending.");
  }
  checkHasContent(input.body, input.attachmentIds);
  const mailbox = await db.query.mailboxes.findFirst({ where: and(eq(mailboxes.workspaceId, workspaceId), eq(mailboxes.id, input.mailboxId)) });
  if (!mailbox) {
    throw notFound("mailbox");
  }
}

function insertCustomer(db: Db, workspaceId: Id, recipient: Recipient, now: Date): Statement {
  return db.insert(customers).values({
    id: recipient.id,
    workspaceId,
    name: recipient.name,
    email: recipient.email,
    company: null,
    licence: null,
    createdAt: isoTime(now),
    lastSeenAt: null,
    trashedAt: null,
  });
}

function insertTicket(db: Db, workspaceId: Id, ticketId: Id, customerId: Id, input: NewConversationInput, now: Date): Statement {
  let assigneeAgentId: Id | null = null;
  if (input.assignee.kind === "agent") {
    assigneeAgentId = input.assignee.agentId;
  }
  return db.insert(tickets).values({
    id: ticketId,
    workspaceId,
    number: nextTicketNumber(workspaceId),
    subject: input.subject.trim(),
    ...statusColumns(input.status, now),
    priority: "normal",
    assigneeKind: input.assignee.kind,
    assigneeAgentId,
    mailboxId: input.mailboxId,
    channel: "email",
    customerId,
    preview: "",
    lastMessageAt: isoTime(now),
    messageCount: 0,
    unread: false,
    chatStatus: null,
    chatCustomerOnline: false,
    chatWaitingSince: null,
    chatCustomerTyping: false,
    snoozedUntil: null,
    mergedIntoTicketId: null,
    createdAt: isoTime(now),
    trashedAt: null,
  });
}

function linkTags(db: Db, workspaceId: Id, ticketId: Id, tagIds: Id[]): Statement[] {
  const statements: Statement[] = [];
  for (const tagId of new Set(tagIds)) {
    statements.push(db.insert(ticketTags).values({ workspaceId, ticketId, tagId }));
  }
  return statements;
}

export async function startConversation(env: Env, db: Db, member: SignedInMember, input: NewConversationInput, now: Date): Promise<Ticket> {
  const workspaceId = member.workspace.id;
  await checkInput(db, workspaceId, input);
  await checkAssignee(db, workspaceId, input.assignee);
  await checkTags(db, workspaceId, input.tagIds);
  const files = await findUploadedFiles(db, workspaceId, input.attachmentIds);
  const recipient = await recipientFor(db, workspaceId, input.to);
  const signature = await signatureFor(db, member, null, "reply");

  const ticketId = newId("tk");
  const statements: Statement[] = [];
  if (recipient.isNew) {
    statements.push(insertCustomer(db, workspaceId, recipient, now));
  }
  statements.push(insertTicket(db, workspaceId, ticketId, recipient.id, input, now));
  statements.push(...linkTags(db, workspaceId, ticketId, input.tagIds));
  const added = addThreadMessage(
    db,
    workspaceId,
    { ticketId, kind: "reply", authorId: member.agent.id, authorName: member.agent.name, body: input.body.trim(), signature, senderEmail: null, files },
    now,
  );
  statements.push(...added.statements);
  await runTogether(db, statements);

  const ticket = await getTicketSummary(db, workspaceId, ticketId);
  if (recipient.isNew) {
    await emitWebhookEvent(env, db, workspaceId, "customer.created", { customer: { id: recipient.id, name: recipient.name, email: recipient.email } });
  }
  await emitConversationEvent(env, db, workspaceId, "conversation.created", ticket, {});
  await sendReplyEmail(env, db, workspaceId, ticketId, added.messageId);
  await tellNewAssignee(env, db, workspaceId, ticket, member.agent);
  await publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId });
  return getFullTicket(db, workspaceId, ticketId);
}
