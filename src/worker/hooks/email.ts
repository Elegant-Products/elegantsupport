import type { Id } from "../../shared/types";
import { openDb, type Db } from "../db/client";
import { recordReplyNotDelivered } from "../domain/email-delivery";
import { PermanentSendError } from "../email/postmark";
import { deliverReplyEmail } from "../email/reply-email";
import { sendEmail } from "../email/send";
import { describeError, enqueueJob, isLastAttempt, type JobHandler } from "../jobs/run-jobs";

/**
 * Outbound email, called by other areas. Owned by the email area; everyone else only
 * calls these. Both only queue a background job, so the caller's request never waits
 * on, or fails with, the email provider. The once-a-minute cron sends it (email/send.ts:
 * Postmark, or the outbox while no Postmark token is set) and tries again when the
 * provider can't take it, up to the job runner's limit.
 */

export const REPLY_EMAIL_JOB = "email.reply";
export const SYSTEM_EMAIL_JOB = "email.system";

interface ReplyEmailJob {
  ticketId: Id;
  messageId: Id;
}

/**
 * Queues an agent's reply on an email ticket: their name, the mailbox's address, the
 * signature, threading headers and attachments. Call it after the reply is saved, for
 * any reply: a note, or a reply in a chat that is still live, isn't sent.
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

/** Queues account email that isn't part of a conversation: password reset, invites, email change, notifications. It comes from SYSTEM_EMAIL_FROM (wrangler.jsonc). */
export async function sendSystemEmail(env: Env, email: SystemEmail): Promise<void> {
  await enqueueJob(openDb(env.DB), email.workspaceId, SYSTEM_EMAIL_JOB, email, new Date());
}

// ---------- The jobs ----------

/** A send Postmark refuses outright fails the same way every time: it's logged, not retried. */
async function unlessRefused(send: () => Promise<void>, what: string): Promise<void> {
  try {
    await send();
  } catch (error) {
    if (error instanceof PermanentSendError) {
      console.error(`ElegantSupport couldn't send ${what}`, error);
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
      console.error(`ElegantSupport couldn't send reply ${payload.messageId}`, error);
      await recordReplyNotDelivered(env, db, job.workspaceId, payload.messageId, error.message);
      return;
    }
    if (isLastAttempt(job)) {
      await recordReplyNotDelivered(env, db, job.workspaceId, payload.messageId, describeError(error));
    }
    throw error;
  }
};

export const sendSystemEmailJob: JobHandler = async (db, env, job) => {
  const email = job.payload as SystemEmail;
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
};
