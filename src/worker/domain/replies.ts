import { and, eq } from "drizzle-orm";
import { TOO_LARGE_FOR_ONE_EMAIL_MESSAGE, tooLargeForItsEmail } from "../../shared/attachments";
import { fillSignature, replyGoesByEmail } from "../../shared/signature";
import type { Id, LiveChat, Message, NewMessageInput, ReplyFinish, TicketStatus, TicketSummary } from "../../shared/types";
import { runTogether, type Db, type Statement } from "../db/client";
import { agents, tickets, users } from "../db/schema";
import { sendReplyEmail } from "../hooks/email";
import type { SignedInMember } from "../env";
import { RequestError } from "../lib/errors";
import { agentChanger, emitConversationEvent, afterTicketChange } from "./ticket-effects";
import { endChat } from "./live-chat";
import { removeSentDraft } from "./reply-drafts";
import { getTicketSummary, selectThread } from "./ticket-records";
import { changedColumns, checkNotMerged, checkNotTrashed } from "./tickets";
import { addThreadMessage, findUploadedFiles, type UploadedFile } from "./thread";

/** An agent's replies and internal notes. */

/** A message needs words or at least one file. */
export function checkHasContent(body: string, attachmentIds: Id[]): void {
  if (body.trim() === "" && attachmentIds.length === 0) {
    throw new RequestError(422, "Write a message before sending.");
  }
}

/**
 * The signature an agent's message carries: only replies that go by email (not to a
 * customer who is in the live chat, not a note), and only when the agent has one. Its variables are filled
 * in now, so the thread shows what the customer got.
 */
export async function signatureFor(db: Db, member: SignedInMember, chat: LiveChat | null, kind: NewMessageInput["kind"]): Promise<string | null> {
  if (kind !== "reply" || !replyGoesByEmail(chat)) {
    return null;
  }
  const [row] = await db
    .select({ signature: agents.signature, jobTitle: users.jobTitle })
    .from(agents)
    .innerJoin(users, eq(users.id, agents.userId))
    .where(and(eq(agents.workspaceId, member.workspace.id), eq(agents.id, member.agent.id)));
  if (!row || row.signature === "") {
    return null;
  }
  return fillSignature(row.signature, { agentName: member.agent.name, jobTitle: row.jobTitle, workspaceName: member.workspace.name });
}

function checkFitsInOneEmail(kind: NewMessageInput["kind"], chat: LiveChat | null, files: UploadedFile[]): void {
  if (tooLargeForItsEmail(kind, chat, files)) {
    throw new RequestError(422, TOO_LARGE_FOR_ONE_EMAIL_MESSAGE);
  }
}

async function findMessage(db: Db, workspaceId: Id, ticketId: Id, messageId: Id): Promise<Message> {
  const thread = await selectThread(db, workspaceId, ticketId);
  const message = thread.find((candidate) => candidate.id === messageId);
  if (!message) {
    throw new Error(`Message ${messageId} wasn't saved.`);
  }
  return message;
}

/** Send and close closes the ticket. Any other reply on a closed ticket waits for the customer again. */
function statusAfterReply(status: TicketStatus, finish: ReplyFinish | undefined): TicketStatus {
  if (finish === "closeTicket") {
    return "closed";
  }
  if (status === "closed") {
    return "pending";
  }
  return status;
}

/** What a reply changes on its ticket: its status, and its live chat when the reply ends it or closes the ticket. */
function ticketChangesOf(db: Db, member: SignedInMember, before: TicketSummary, finish: ReplyFinish | undefined, now: Date): Statement[] {
  const workspaceId = member.workspace.id;
  const statements: Statement[] = [];
  const chatIsLive = before.chat !== null && before.chat.status !== "ended";
  if (finish !== undefined && chatIsLive) {
    statements.push(...endChat(db, workspaceId, { id: member.agent.id, name: member.agent.name }, before.id, now));
  }
  const columns = changedColumns({ status: statusAfterReply(before.status, finish) }, before, now);
  if (Object.keys(columns).length > 0) {
    statements.push(
      db
        .update(tickets)
        .set(columns)
        .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, before.id))),
    );
  }
  return statements;
}

/**
 * Adds a reply or a note. A reply on a closed ticket waits for the customer again, so
 * the ticket goes to Pending; a note leaves the status alone. Every reply is queued as an
 * email, which goes unless the customer is in the live chat to read it there. Send and
 * close and End chat are saved with the reply, so they never wait on a second request.
 */
export async function addAgentMessage(env: Env, db: Db, member: SignedInMember, ticketId: Id, input: NewMessageInput, now: Date): Promise<Message> {
  const workspaceId = member.workspace.id;
  const before = await getTicketSummary(db, workspaceId, ticketId);
  checkNotMerged(before);
  checkNotTrashed(before);
  checkHasContent(input.body, input.attachmentIds);
  const files = await findUploadedFiles(db, workspaceId, input.attachmentIds);
  checkFitsInOneEmail(input.kind, before.chat, files);
  const signature = await signatureFor(db, member, before.chat, input.kind);

  const added = addThreadMessage(
    db,
    workspaceId,
    { ticketId, kind: input.kind, authorId: member.agent.id, authorName: member.agent.name, body: input.body, signature, senderEmail: null, files },
    now,
  );
  const statements: Statement[] = [...added.statements, removeSentDraft(db, member, ticketId, input.kind)];
  if (input.kind === "reply") {
    statements.push(...ticketChangesOf(db, member, before, input.finish, now));
  }
  await runTogether(db, statements);

  const after = await getTicketSummary(db, workspaceId, ticketId);
  if (input.kind === "reply") {
    await emitConversationEvent(env, db, workspaceId, "conversation.agent_replied", after, { messageId: added.messageId });
  }
  if (input.kind === "reply") {
    await sendReplyEmail(env, db, workspaceId, ticketId, added.messageId);
  }
  await afterTicketChange(env, db, agentChanger(member), before, after, now, input.askForRating);
  return findMessage(db, workspaceId, ticketId, added.messageId);
}
