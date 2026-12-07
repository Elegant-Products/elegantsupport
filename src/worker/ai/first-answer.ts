import { and, eq } from "drizzle-orm";
import { replyGoesByEmail } from "../../shared/signature";
import type { Id, Ticket } from "../../shared/types";
import { runTogether, type Db, type Statement } from "../db/client";
import { aiFirstAnswers, customers } from "../db/schema";
import { readAiSettings, type StoredAiSettings } from "../domain/ai-settings";
import { AUTOMATION_AUTHOR_ID } from "../domain/automation-engine";
import { mayReplyAutomatically } from "../domain/automatic-replies";
import { addThreadMessage } from "../domain/thread";
import type { TicketChanger } from "../domain/ticket-effects";
import { getFullTicket } from "../domain/ticket-records";
import { changeTicket } from "../domain/tickets";
import { sendReplyEmail } from "../hooks/email";
import { publishLiveEvent } from "../hooks/realtime";
import { enqueueJob, type JobHandler } from "../jobs/run-jobs";
import { RequestError } from "../lib/errors";
import { isoTime } from "../lib/time";
import { AI_AUTHOR_ID, AI_AUTHOR_NAME } from "./author";
import { AiError } from "./errors";
import { findRelevantArticles, loadHelpCentreArticles } from "./knowledge";
import { answerInstructions, answerPrompt, confidentAnswer, parseModelAnswer, type ConfidentAnswer, type ModelAnswer } from "./prompts";
import { findWorkspaceName, runAiTask } from "./teammate";

/**
 * "Reply on its own to simple questions, hand off the rest" (mode resolve_simple). Each new
 * customer conversation queues a job; the job, never the customer's request, asks the model.
 *
 * - Answered: only under the confidence rule (prompts.ts → confidentAnswer): the model rates
 *   its answer "high", it rests on help-centre articles that matched the question, and it
 *   names only those. The AI teammate replies with the answer and links to those articles,
 *   the ticket goes to Pending and to the AI teammate, so the AI view shows it.
 * - Anything else is handed off: the handoff message goes to the customer (when there is
 *   one), the ticket stays in Unassigned, and a note says why.
 * - It stays out altogether when someone is already on the conversation (a teammate or a
 *   rule replied, noted or assigned it), for live chats, for closed, merged or trashed
 *   tickets, and for mail from addresses nobody reads, like no-reply@. (Mail that says it is
 *   automatic, Auto-Submitted or Precedence: bulk, never becomes a ticket at all.) It also
 *   stays out where mayReplyAutomatically (domain/automatic-replies.ts) says no.
 * - Never twice: the outcome row and the thread messages land in one batch, keyed by the ticket.
 */

export const FIRST_ANSWER_JOB = "ai.first_answer";

interface FirstAnswerJob {
  ticketId: Id;
}

/**
 * An answer is a few sentences in a small JSON object. Reasoning models count their
 * thinking against this too, so it leaves them room without paying for an essay.
 */
const MAX_OUTPUT_TOKENS = 2_000;
/** Nobody is waiting on the job, but the cron's lease is ten minutes. */
const TIMEOUT_MS = 60_000;

function mayReplyOnItsOwn(settings: StoredAiSettings): boolean {
  return settings.enabled && settings.mode === "resolve_simple";
}

/** Queues the job for a new customer conversation, while the AI teammate may reply on its own. */
export async function queueFirstAnswer(db: Db, workspaceId: Id, ticketId: Id, now: Date): Promise<void> {
  if (!mayReplyOnItsOwn(await readAiSettings(db, workspaceId))) {
    return;
  }
  const job: FirstAnswerJob = { ticketId };
  await enqueueJob(db, workspaceId, FIRST_ANSWER_JOB, job, now);
}

export const firstAnswerJob: JobHandler = async (db, env, job) => {
  const payload = job.payload as FirstAnswerJob;
  await answerNewConversation(env, db, job.workspaceId, payload.ticketId, new Date());
};

// ---------- Staying out ----------

/** No-reply and bounce addresses: an answer would go nowhere, or start a loop. */
const UNREAD_SENDER = /^(no-?reply|do-?not-?reply|mailer-daemon|postmaster|bounces?)([+._-]|$)/;

function isUnreadAddress(email: string): boolean {
  const localPart = email.split("@")[0].toLowerCase();
  return UNREAD_SENDER.test(localPart);
}

/** A teammate or a rule has assigned, answered or noted it. The out-of-hours reply doesn't count. */
function someoneIsOnIt(ticket: Ticket): boolean {
  if (ticket.assignee.kind !== "none") {
    return true;
  }
  for (const message of ticket.messages) {
    const taken = message.kind === "reply" || message.kind === "note";
    if (taken && message.authorId !== AUTOMATION_AUTHOR_ID) {
      return true;
    }
  }
  return false;
}

function staysOut(ticket: Ticket, customerEmail: string): boolean {
  if (ticket.trashedAt !== null || ticket.mergedInto !== null || ticket.status === "closed") {
    return true;
  }
  // A live chat waits for a teammate in the Chats view; the widget's AI first responder is a separate setting.
  if (ticket.chat !== null) {
    return true;
  }
  return isUnreadAddress(customerEmail) || someoneIsOnIt(ticket);
}

// ---------- Deciding ----------

type Decision = { kind: "answer"; answer: ConfidentAnswer } | { kind: "handOff"; reason: string };

function handOff(reason: string): Decision {
  return { kind: "handOff", reason };
}

/** The subject and the customer's first message: what they asked. */
function questionOf(ticket: Ticket): string {
  const first = ticket.messages.find((message) => message.kind === "customer");
  return `${ticket.subject}\n${first?.body ?? ""}`;
}

function notConfidentReason(parsed: ModelAnswer | null): string {
  if (parsed === null) {
    return "The AI teammate's answer couldn't be read, so it wasn't sent.";
  }
  if (parsed.confidence === "high") {
    return "The AI teammate's answer didn't rest on the articles it was given, so it wasn't sent.";
  }
  return `The help-centre articles don't answer this with high confidence (the AI teammate rated its answer ${parsed.confidence}).`;
}

async function decide(env: Env, db: Db, workspaceId: Id, settings: StoredAiSettings, ticket: Ticket, now: Date): Promise<Decision> {
  if (!settings.useKnowledgeBase) {
    return handOff("“Answer from the knowledge base” is off, so the AI teammate doesn't reply on its own.");
  }
  const question = questionOf(ticket);
  const articles = findRelevantArticles(await loadHelpCentreArticles(env, db, workspaceId), question);
  if (articles.length === 0) {
    return handOff("No help-centre article matches this question.");
  }
  const name = await findWorkspaceName(db, workspaceId);
  const task = {
    feature: "first_answer" as const,
    instructions: answerInstructions(name),
    prompt: answerPrompt(question, articles),
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    timeoutMs: TIMEOUT_MS,
  };
  let text: string;
  try {
    text = await runAiTask(env, db, workspaceId, settings, task, now);
  } catch (error) {
    if (error instanceof AiError) {
      return handOff(error.message);
    }
    throw error;
  }
  const parsed = parseModelAnswer(text);
  const answer = confidentAnswer(parsed, articles);
  if (answer === null) {
    return handOff(notConfidentReason(parsed));
  }
  return { kind: "answer", answer };
}

// ---------- Writing it down ----------

function aiMessage(db: Db, workspaceId: Id, ticketId: Id, kind: "reply" | "note", body: string, now: Date) {
  return addThreadMessage(db, workspaceId, { ticketId, kind, authorId: AI_AUTHOR_ID, authorName: AI_AUTHOR_NAME, body, signature: null, senderEmail: null, files: [] }, now);
}

function outcomeRow(db: Db, workspaceId: Id, ticketId: Id, outcome: "answered" | "handed_off", reason: string, now: Date): Statement {
  return db.insert(aiFirstAnswers).values({ ticketId, workspaceId, outcome, reason, createdAt: isoTime(now) });
}

async function hasOutcome(db: Db, ticketId: Id): Promise<boolean> {
  const row = await db.query.aiFirstAnswers.findFirst({ columns: { ticketId: true }, where: eq(aiFirstAnswers.ticketId, ticketId) });
  return row !== undefined;
}

/** Lands the outcome with its messages; false when another run already did (the outcome's key refused the batch). */
async function landOnce(db: Db, ticketId: Id, statements: Statement[]): Promise<boolean> {
  try {
    await runTogether(db, statements);
    return true;
  } catch (error) {
    if (await hasOutcome(db, ticketId)) {
      return false;
    }
    throw error;
  }
}

/** The answer, then a link to each article it rests on. */
function answerWithLinks(answer: ConfidentAnswer): string {
  const lines = [answer.text, ""];
  for (const article of answer.articles) {
    lines.push(`- [${article.title}](${article.url})`);
  }
  return lines.join("\n");
}

function titlesOf(answer: ConfidentAnswer): string {
  const titles: string[] = [];
  for (const article of answer.articles) {
    titles.push(article.title);
  }
  return titles.join(", ");
}

function aiChanger(workspaceId: Id): TicketChanger {
  return { workspaceId, actor: { id: AI_AUTHOR_ID, name: AI_AUTHOR_NAME }, byRule: false };
}

async function sendAnswer(env: Env, db: Db, workspaceId: Id, ticket: Ticket, answer: ConfidentAnswer, now: Date): Promise<void> {
  const reply = aiMessage(db, workspaceId, ticket.id, "reply", answerWithLinks(answer), now);
  const outcome = outcomeRow(db, workspaceId, ticket.id, "answered", `Answered from: ${titlesOf(answer)}`, now);
  if (!(await landOnce(db, ticket.id, [outcome, ...reply.statements]))) {
    return;
  }
  await changeTicket(env, db, aiChanger(workspaceId), ticket.id, { status: "pending", assignee: { kind: "ai" } }, now);
  if (replyGoesByEmail(ticket.chat)) {
    await sendReplyEmail(env, db, workspaceId, ticket.id, reply.messageId);
  }
}

/** The ticket is already in Unassigned: the AI teammate stays out of anything someone has assigned. */
async function handTicketOff(env: Env, db: Db, workspaceId: Id, ticket: Ticket, settings: StoredAiSettings, reason: string, now: Date): Promise<void> {
  const statements: Statement[] = [outcomeRow(db, workspaceId, ticket.id, "handed_off", reason, now)];
  let replyId: Id | null = null;
  if (settings.handoffMessage !== "") {
    const reply = aiMessage(db, workspaceId, ticket.id, "reply", settings.handoffMessage, now);
    statements.push(...reply.statements);
    replyId = reply.messageId;
  }
  statements.push(...aiMessage(db, workspaceId, ticket.id, "note", `Handed to the team. ${reason}`, now).statements);
  if (!(await landOnce(db, ticket.id, statements))) {
    return;
  }
  if (replyId !== null && replyGoesByEmail(ticket.chat)) {
    await sendReplyEmail(env, db, workspaceId, ticket.id, replyId);
  }
  await publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId: ticket.id });
}

// ---------- The job ----------

async function findTicket(db: Db, workspaceId: Id, ticketId: Id): Promise<Ticket | null> {
  try {
    return await getFullTicket(db, workspaceId, ticketId);
  } catch (error) {
    // Deleted for good before the job ran.
    if (error instanceof RequestError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

async function customerEmailOf(db: Db, workspaceId: Id, customerId: Id): Promise<string> {
  const customer = await db.query.customers.findFirst({
    columns: { email: true },
    where: and(eq(customers.workspaceId, workspaceId), eq(customers.id, customerId)),
  });
  return customer?.email ?? "";
}

export async function answerNewConversation(env: Env, db: Db, workspaceId: Id, ticketId: Id, now: Date): Promise<void> {
  // The settings may have changed since the job was queued.
  const settings = await readAiSettings(db, workspaceId);
  if (!mayReplyOnItsOwn(settings) || (await hasOutcome(db, ticketId))) {
    return;
  }
  const ticket = await findTicket(db, workspaceId, ticketId);
  if (ticket === null || staysOut(ticket, await customerEmailOf(db, workspaceId, ticket.customerId))) {
    return;
  }
  if (!(await mayReplyAutomatically(db, workspaceId, ticket))) {
    return;
  }
  const decision = await decide(env, db, workspaceId, settings, ticket, now);
  // A teammate may have stepped in while the model was thinking.
  const latest = await findTicket(db, workspaceId, ticketId);
  if (latest === null || someoneIsOnIt(latest)) {
    return;
  }
  if (decision.kind === "answer") {
    await sendAnswer(env, db, workspaceId, ticket, decision.answer, now);
    return;
  }
  await handTicketOff(env, db, workspaceId, ticket, settings, decision.reason, now);
}
