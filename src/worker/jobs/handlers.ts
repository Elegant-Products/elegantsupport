import { RATING_JOB_KIND, sendRatingEmail } from "../domain/rating-requests";
import type { JobHandler } from "./run-jobs";

/**
 * What each kind of job does, by its `kind`. A handler must be safe to run twice:
 * a job whose run fails is tried again later. Features add their kinds here, like
 * "snooze.end" or "satisfaction.ask".
 */
export const jobHandlers: Record<string, JobHandler> = {
  // Satisfaction ratings: the rating email, after the workspace's delay.
  [RATING_JOB_KIND]: sendRatingEmail,
};
