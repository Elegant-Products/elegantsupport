import type { Id } from "../../shared/types";
import { openDb, type Db } from "../db/client";
import { composeAccountEmail, type AccountEmail } from "../domain/account-emails";
import { recordReplyNotDelivered } from "../domain/email-delivery";
import { PermanentSendError } from "../email/postmark";
import { deliverReplyEmail } from "../email/reply-email";
import { sendEmail } from "../email/send";
import { describeError, enqueueJob, isLastAttempt, type JobHandler } from "../jobs/run-jobs";

/**
 * Outbound email, called by other areas. Owned by the email area; everyone else only
 * calls these. Each only queues a background job, so the caller's request never waits
 * on, or fails with, the email provider. The once-a-minute cron sends it (email/send.ts:
 * Postmark, or the outbox while no Postmark token is set) and tries again when the
 * provider can't take it, up to the job runner's limit.
 */

export const REPLY_EMAIL_JOB = "email.reply";
export const SYSTEM_EMAIL_JOB = "email.system";
export const ACCOUNT_EMAIL_JOB = "email.account";

interface ReplyEmailJob {
  ticketId: Id;
  messageId: Id;
}

/**
 * Queues a reply to the customer: the author's name, the mailbox's address, the
 * signature, threading headers and attachments. Call it after the reply is saved, for
 * any reply. The job decides whether it goes (email/reply-email.ts), so a customer who
 * leaves the live chat before it runs still gets the reply, and one who is in it doesn't
 * get it twice.
 */
export async function sendReplyEmail(_env: Env, db: Db, workspaceId: Id, ticketId: Id, messageId: Id): Promise<void> {
  const job: ReplyEmailJob = { ticketId, messageId };
  await enqueueJob(db, workspaceId, REPLY_EMAIL_JOB, job, new Date());
}

export interface SystemEmail {
  /** The workspace the email is about; its background job belongs to it. */
  workspaceId: Id;
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/**
 * Queues email that isn't part of a conversation, like notifications. It comes from
 * SYSTEM_EMAIL_FROM (wrangler.jsonc). Never put a link's token in one: the queued job
 * keeps the email as it is. Emails with a link go through sendAccountEmail.
 */
export async function sendSystemEmail(env: Env, email: SystemEmail): Promise<void> {
  await enqueueJob(openDb(env.DB), email.workspaceId, SYSTEM_EMAIL_JOB, email, new Date());
}

/**
 * Queues an email whose link opens an account page: an invite, a password reset, an
 * email-change confirmation. The job names the link's row; its token is only made when
 * the email goes (domain/account-emails.ts), so no usable token waits in the queue.
 */
export async function sendAccountEmail(env: Env, email: AccountEmail): Promise<void> {
  await enqueueJob(openDb(env.DB), email.workspaceId, ACCOUNT_EMAIL_JOB, email, new Date());
}

// ---------- The jobs ----------

/** A send Postmark refuses outright fails the same way every time: it's logged, not retried. */
async function unlessRefused(send: () => Promise<void>, what: string): Promise<void> {
  try {
    await send();
  } catch (error) {
    if (error instanceof PermanentSendError) {
      console.error(`Elegant Support couldn't send ${what}`, error);
      return;
    }
    throw error;
  }
}

/** A reply Postmark refuses, or whose last try fails, is marked "Not delivered" in the thread, with the reason. */
export const sendReplyEmailJob: JobHandler = async (db, env, job) => {
  const payload = job.payload as ReplyEmailJob;
  try {
    await deliverReplyEmail(env, db, job.workspaceId, payload.ticketId, payload.messageId, new Date());
  } catch (error) {
    // Postmark refused the email itself: sending it again won't help.
    if (error instanceof PermanentSendError) {
      console.error(`Elegant Support couldn't send reply ${payload.messageId}`, error);
      await recordReplyNotDelivered(env, db, job.workspaceId, payload.messageId, error.message);
      return;
    }
    if (isLastAttempt(job)) {
      await recordReplyNotDelivered(env, db, job.workspaceId, payload.messageId, describeError(error));
    }
    throw error;
  }
};

/**
 * Sends a system email now, from SYSTEM_EMAIL_FROM. For a job that writes its email as it
 * runs, like the rating email; anything else queues it with sendSystemEmail.
 */
export async function deliverSystemEmail(env: Env, db: Db, email: SystemEmail): Promise<void> {
  const outgoing = {
    workspaceId: email.workspaceId,
    from: env.SYSTEM_EMAIL_FROM,
    to: email.to,
    replyTo: null,
    subject: email.subject,
    text: email.text,
    html: email.html ?? null,
    headers: {},
    attachments: [],
  };
  await unlessRefused(async () => {
    await sendEmail(env, db, outgoing, new Date());
  }, `"${email.subject}" to ${email.to}`);
}

export const sendSystemEmailJob: JobHandler = async (db, env, job) => {
  await deliverSystemEmail(env, db, job.payload as SystemEmail);
};

export const sendAccountEmailJob: JobHandler = async (db, env, job) => {
  const email = await composeAccountEmail(env, db, job.payload as AccountEmail);
  if (email === null) {
    return;
  }
  await deliverSystemEmail(env, db, email);
};
