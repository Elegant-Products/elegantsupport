import { and, eq, gt, sql } from "drizzle-orm";
import type { Id } from "../../shared/types";
import { hashToken, randomToken } from "../auth/tokens";
import type { Db } from "../db/client";
import { inOpenWorkspace } from "../db/open-workspaces";
import { customers, jobs, mailboxes, ratingRequests, tickets, workspaces } from "../db/schema";
import { formatAddress, withPlusTag } from "../email/addresses";
import { sendFromMailbox } from "../email/mailbox-sender";
import { PermanentSendError } from "../email/postmark";
import { deliverSystemEmail } from "../hooks/email";
import { enqueueJob, type JobHandler } from "../jobs/run-jobs";
import { appOrigin } from "../lib/app-url";
import { isoTime } from "../lib/time";
import { isAutomatedSender } from "./automated-senders";
import { hasBeenAnswered } from "./automatic-replies";
import { ratingEmail } from "./rating-email";
import { getSatisfactionSettings, ratingRefusal } from "./satisfaction";

/**
 * Asking a customer to rate a closed conversation. Closing queues a job for the
 * workspace's delay; when it runs, and the ticket is still closed, unrated and not in
 * Trash, the customer gets an email (never when nobody answered them, or when the
 * sender is a program) whose three links each record a rating with one
 * click. The links need no sign-in: each email holds a random token whose SHA-256 is
 * in rating_requests, and it works for 30 days. A conversation that came by email
 * gets it from its mailbox (email/mailbox-sender.ts) with the ticket's Reply-To, so a
 * customer who answers the email instead of clicking reaches the ticket; one from the
 * widget gets it from the install's own address.
 */

export const RATING_JOB_KIND = "satisfaction.ask";

const HOUR_MS = 60 * 60_000;
const LINK_DAYS = 30;
const DAY_MS = 24 * HOUR_MS;

interface RatingJobPayload {
  ticketId: Id;
}

/** Takes back the ticket's rating email if it's still waiting. */
export async function cancelRatingEmail(db: Db, workspaceId: Id, ticketId: Id): Promise<void> {
  await db
    .delete(jobs)
    .where(
      and(
        eq(jobs.workspaceId, workspaceId),
        eq(jobs.kind, RATING_JOB_KIND),
        eq(jobs.status, "pending"),
        sql`json_extract(${jobs.payload}, '$.ticketId') = ${ticketId}`,
      ),
    );
}

/**
 * Called when a ticket closes: queues the rating email, unless ratings are off or the
 * conversation was already rated. It replaces one still waiting from an earlier close, so
 * a ticket closed twice asks once.
 */
export async function scheduleRatingEmail(db: Db, workspaceId: Id, ticketId: Id, now: Date): Promise<void> {
  await cancelRatingEmail(db, workspaceId, ticketId);
  if ((await ratingRefusal(db, workspaceId, ticketId)) !== null) {
    return;
  }
  const settings = await getSatisfactionSettings(db, workspaceId);
  const sendAt = new Date(now.getTime() + settings.delayHours * HOUR_MS);
  const payload: RatingJobPayload = { ticketId };
  await enqueueJob(db, workspaceId, RATING_JOB_KIND, payload, sendAt);
}

/**
 * The job: sends the email if the ticket can still be rated. Its link's id is the
 * job's, so running twice replaces the first link rather than adding another. A send
 * that fails throws, and the retry makes a fresh link.
 */
export const sendRatingEmail: JobHandler = async (db, env, job) => {
  const { ticketId } = job.payload as RatingJobPayload;
  const workspaceId = job.workspaceId;
  // Reopened, moved to Trash or rated since it closed, or ratings were turned off: nothing to ask.
  if ((await ratingRefusal(db, workspaceId, ticketId)) !== null) {
    return;
  }
  const [row] = await db
    .select({ ticket: tickets, customer: customers, workspace: workspaces })
    .from(tickets)
    .innerJoin(customers, eq(customers.id, tickets.customerId))
    .innerJoin(workspaces, eq(workspaces.id, tickets.workspaceId))
    .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId)))
    .limit(1);
  if (!row) {
    return;
  }
  // There's no help to rate when nobody answered, and no one to rate it when a program wrote in.
  if (!(await hasBeenAnswered(db, workspaceId, ticketId)) || (await isAutomatedSender(env, db, workspaceId, ticketId, row.customer))) {
    return;
  }
  const now = new Date();
  const token = randomToken();
  const tokenHash = await hashToken(token);
  const expiresAt = isoTime(new Date(now.getTime() + LINK_DAYS * DAY_MS));
  await db
    .insert(ratingRequests)
    .values({ id: job.id, workspaceId, ticketId, tokenHash, createdAt: isoTime(now), expiresAt })
    .onConflictDoUpdate({ target: ratingRequests.id, set: { tokenHash, createdAt: isoTime(now), expiresAt } });

  const settings = await getSatisfactionSettings(db, workspaceId);
  const email = ratingEmail({
    appUrl: appOrigin(env),
    token,
    workspaceName: row.workspace.name,
    customerName: row.customer.name,
    ticketNumber: row.ticket.number,
    ticketSubject: row.ticket.subject,
    question: settings.question,
    askForComment: settings.askForComment,
  });
  // Sent from here rather than queued again, so the link's token never waits in a job.
  const mailbox = await findTicketMailbox(db, workspaceId, row.ticket.mailboxId);
  if (mailbox === null) {
    await deliverSystemEmail(env, db, { workspaceId, to: row.customer.email, ...email });
    return;
  }
  try {
    await sendFromMailbox(
      env,
      db,
      mailbox,
      row.workspace.name,
      {
        workspaceId,
        to: row.customer.email,
        replyTo: formatAddress(row.workspace.name, withPlusTag(mailbox.forwardingAddress, ticketId)),
        subject: email.subject,
        text: email.text,
        html: email.html,
        headers: {},
        attachments: [],
      },
      now,
    );
  } catch (error) {
    // Postmark refused the email itself (a bad address): sending it again won't help.
    if (error instanceof PermanentSendError) {
      console.error(`Elegant Support couldn't send the rating email for ticket ${ticketId}`, error);
      return;
    }
    throw error;
  }
};

async function findTicketMailbox(db: Db, workspaceId: Id, mailboxId: Id | null): Promise<typeof mailboxes.$inferSelect | null> {
  if (mailboxId === null) {
    return null;
  }
  const mailbox = await db.query.mailboxes.findFirst({ where: and(eq(mailboxes.workspaceId, workspaceId), eq(mailboxes.id, mailboxId)) });
  return mailbox ?? null;
}

export interface RatingRequest {
  workspaceId: Id;
  ticketId: Id;
}

/** The ticket a rating link is for, or null when the link is unknown or has expired. */
export async function findRatingRequest(db: Db, token: string, now: Date): Promise<RatingRequest | null> {
  const row = await db.query.ratingRequests.findFirst({
    where: and(eq(ratingRequests.tokenHash, await hashToken(token)), gt(ratingRequests.expiresAt, isoTime(now)), inOpenWorkspace(ratingRequests.workspaceId)),
  });
  if (!row) {
    return null;
  }
  return { workspaceId: row.workspaceId, ticketId: row.ticketId };
}
