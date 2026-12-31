import { FIRST_ANSWER_JOB, firstAnswerJob } from "../ai/first-answer";
import { AUTO_CLOSE_JOB, autoCloseJob } from "../domain/auto-close";
import { DATA_EXPORT_JOB, dataExportJob } from "../domain/data-export-job";
import { NOTIFICATION_EMAIL_JOB, sendNotificationEmail } from "../domain/notification-emails";
import { RATING_JOB_KIND, sendRatingEmail } from "../domain/rating-requests";
import { endSnoozeJob, SNOOZE_END_JOB } from "../domain/snooze";
import { deliverWebhookEvent, WEBHOOK_JOB_KIND } from "../domain/webhook-delivery";
import { ACCOUNT_EMAIL_JOB, REPLY_EMAIL_JOB, sendAccountEmailJob, sendReplyEmailJob, sendSystemEmailJob, SYSTEM_EMAIL_JOB } from "../hooks/email";
import type { JobHandler } from "./run-jobs";

/**
 * What each kind of job does, by its `kind`. A handler must be safe to run twice:
 * a job whose run fails is tried again later. Features add their kinds here, like
 * "snooze.end" or "satisfaction.ask".
 */
export const jobHandlers: Record<string, JobHandler> = {
  [SNOOZE_END_JOB]: endSnoozeJob,
  // Email goes out from the queue, so no request waits on the provider.
  [REPLY_EMAIL_JOB]: sendReplyEmailJob,
  [SYSTEM_EMAIL_JOB]: sendSystemEmailJob,
  [ACCOUNT_EMAIL_JOB]: sendAccountEmailJob,
  // An alert to an agent, unless they saw the ticket while it waited.
  [NOTIFICATION_EMAIL_JOB]: sendNotificationEmail,
  // Satisfaction ratings: the rating email, after the workspace's delay.
  [RATING_JOB_KIND]: sendRatingEmail,
  // Webhooks: one signed delivery of one event to one endpoint, retried with backoff.
  [WEBHOOK_JOB_KIND]: deliverWebhookEvent,
  // The AI teammate: answers a new conversation on its own, or hands it to the team.
  [FIRST_ANSWER_JOB]: firstAnswerJob,
  // Auto-close: one stale Pending ticket the hourly sweep found.
  [AUTO_CLOSE_JOB]: autoCloseJob,
  // Export data: the archive, a few files a run, then put together.
  [DATA_EXPORT_JOB]: dataExportJob,
};
