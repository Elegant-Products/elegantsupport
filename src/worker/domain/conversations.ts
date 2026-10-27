import { and, eq, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import type { ConversationRecipient, Id, NewConversationInput, Ticket } from "../../shared/types";
import { runTogether, type Db, type Statement } from "../db/client";
import { customers, mailboxes, tickets, ticketTags, workspaces } from "../db/schema";
import { sendReplyEmail } from "../hooks/email";
import { emitWebhookEvent } from "../hooks/automations";
import { publishLiveEvent } from "../hooks/realtime";
import type { SignedInMember } from "../env";
import { notFound, RequestError } from "../lib/errors";
import { newId } from "../lib/ids";
import { isoTime } from "../lib/time";
import { upsertCustomer, type FoundCustomer } from "./customer-conversations";
import { checkHasContent, signatureFor } from "./replies";
import { emitConversationEvent, tellNewAssignee } from "./ticket-effects";
import { getFullTicket, getTicketSummary } from "./ticket-records";
import { statusColumns } from "./ticket-status";
import { checkAssignee, checkTags } from "./tickets";
import { addThreadMessage, findUploadedFiles } from "./thread";

/** An agent starting an email conversation: find or create the customer, then the ticket and its first message, which is emailed. */

/**
 * Ticket numbers. Each workspace counts them in workspaces.last_ticket_number, so a
 * number is never given twice, even after its ticket is deleted for good. A new
 * ticket's batch takes the next number first (takeTicketNumber), then its INSERT reads
 * it (takenTicketNumber). A batch lands whole and D1 runs a database's writes one at a
 * time, so two tickets created at once can't take the same number. Every new ticket
 * is numbered this way.
 */
export function takeTicketNumber(db: Db, workspaceId: Id): Statement {
  return db
    .update(workspaces)
    .set({ lastTicketNumber: sql`${workspaces.lastTicketNumber} + 1` })
    .where(eq(workspaces.id, workspaceId));
}

/** The number takeTicketNumber took, for the ticket's INSERT in the same batch. */
export function takenTicketNumber(workspaceId: Id): SQL<number> {
  return sql<number>`(SELECT ${workspaces.lastTicketNumber} FROM ${workspaces} WHERE ${workspaces.id} = ${workspaceId})`;
}

const emailAddress = z.email();

function checkCustomerNotTrashed(customer: { name: string; trashedAt: string | null }): void {
  if (customer.trashedAt !== null) {
    throw new RequestError(409, `${customer.name} is in Trash. Restore them from Trash first.`);
  }
}

/**
 * The customer behind an email address: the one who already has it, or a new one,
 * added by upsertCustomer like every other customer (so a new one goes by the start of
 * their address until they write in with their name). One in Trash is refused: the
 * agent restores them first.
 */
async function customerForEmail(db: Db, workspaceId: Id, rawEmail: string, now: Date): Promise<FoundCustomer> {
  const email = rawEmail.trim();
  if (!emailAddress.safeParse(email).success) {
    throw new RequestError(422, `“${email}” isn't an email address. Check it and try again.`);
  }
  const existing = await db.query.customers.findFirst({ where: and(eq(customers.workspaceId, workspaceId), eq(customers.email, email.toLowerCase())) });
  if (existing) {
    checkCustomerNotTrashed(existing);
  }
  return upsertCustomer(db, workspaceId, { email, name: "" }, now);
}

async function recipientFor(db: Db, workspaceId: Id, to: ConversationRecipient, now: Date): Promise<FoundCustomer> {
  if (to.kind === "email") {
    return customerForEmail(db, workspaceId, to.email, now);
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

function insertTicket(db: Db, workspaceId: Id, ticketId: Id, customerId: Id, input: NewConversationInput, now: Date): Statement {
  let assigneeAgentId: Id | null = null;
  if (input.assignee.kind === "agent") {
    assigneeAgentId = input.assignee.agentId;
  }
  return db.insert(tickets).values({
    id: ticketId,
    workspaceId,
    number: takenTicketNumber(workspaceId),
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
  const signature = await signatureFor(db, member, null, "reply");
  // Last, after every check: a new customer is saved here.
  const recipient = await recipientFor(db, workspaceId, input.to, now);

  const ticketId = newId("tk");
  const statements: Statement[] = [takeTicketNumber(db, workspaceId)];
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
