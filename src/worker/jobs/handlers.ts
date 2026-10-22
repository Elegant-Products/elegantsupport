import { endSnoozeJob, SNOOZE_END_JOB } from "../domain/snooze";
import { REPLY_EMAIL_JOB, sendReplyEmailJob, sendSystemEmailJob, SYSTEM_EMAIL_JOB } from "../hooks/email";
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
};
