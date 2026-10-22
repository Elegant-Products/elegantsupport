import { endSnoozeJob, SNOOZE_END_JOB } from "../domain/snooze";
import type { JobHandler } from "./run-jobs";

/**
 * What each kind of job does, by its `kind`. A handler must be safe to run twice:
 * a job whose run fails is tried again later. Features add their kinds here, like
 * "snooze.end" or "satisfaction.ask".
 */
export const jobHandlers: Record<string, JobHandler> = {
  [SNOOZE_END_JOB]: endSnoozeJob,
};
