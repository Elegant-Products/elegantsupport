import { RATING_JOB_KIND, sendRatingEmail } from "../domain/rating-requests";
import { endSnoozeJob, SNOOZE_END_JOB } from "../domain/snooze";
import { deliverWebhookEvent, WEBHOOK_JOB_KIND } from "../domain/webhook-delivery";
import type { JobHandler } from "./run-jobs";

/**
 * What each kind of job does, by its `kind`. A handler must be safe to run twice:
 * a job whose run fails is tried again later. Features add their kinds here, like
 * "snooze.end" or "satisfaction.ask".
 */
export const jobHandlers: Record<string, JobHandler> = {
  [SNOOZE_END_JOB]: endSnoozeJob,
  // Satisfaction ratings: the rating email, after the workspace's delay.
  [RATING_JOB_KIND]: sendRatingEmail,
  // Webhooks: one signed delivery of one event to one endpoint, retried with backoff.
  [WEBHOOK_JOB_KIND]: deliverWebhookEvent,
};
