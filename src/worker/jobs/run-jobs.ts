import { and, asc, eq, inArray, lte, or, sql } from "drizzle-orm";
import type { Id } from "../../shared/types";
import type { Db } from "../db/client";
import { jobs } from "../db/schema";
import { newId } from "../lib/ids";
import { isoTime, minutesFrom } from "../lib/time";

/**
 * Background jobs: rows in the jobs table, worked through by the once-a-minute cron.
 *
 * - Claiming is one UPDATE … WHERE id IN (SELECT …) RETURNING statement. D1 runs a
 *   database's writes one at a time, so a single statement is atomic: two cron runs
 *   that overlap can never claim the same job. The claim marks the job "running",
 *   stamps it with the run's own id (claimed_by) and a lease.
 * - Only the run that holds the claim may finish the job (the update checks
 *   claimed_by). A run that dies leaves the job "running"; once its lease ends, the
 *   next cron run claims it again.
 * - A job that fails waits longer before each retry (RETRY_DELAYS_MINUTES). After
 *   MAX_ATTEMPTS tries it is "dead": never run again, kept with its last error.
 * - A job that's done is deleted by the hourly sweep a day later (deleteFinishedJobs).
 */

export type JobRow = typeof jobs.$inferSelect;
export type JobHandler = (db: Db, env: Env, job: JobRow) => Promise<void>;

const JOBS_PER_RUN = 25;
/** Long enough for a full run: 25 jobs that each wait out a 10-second webhook timeout. */
const LEASE_MINUTES = 10;
/** How long to wait after the 1st, 2nd, … failed try. Six tries span about ten and a half hours. */
const RETRY_DELAYS_MINUTES = [1, 5, 30, 120, 480];
const MAX_ATTEMPTS = RETRY_DELAYS_MINUTES.length + 1;
/** How long a done job is kept. Dead ones stay, for a look at their last error. */
const DONE_JOB_KEEP_MINUTES = 24 * 60;

export async function enqueueJob(db: Db, workspaceId: Id, kind: string, payload: unknown, runAt: Date): Promise<void> {
  await db.insert(jobs).values({
    id: newId("job"),
    workspaceId,
    kind,
    payload,
    runAt: isoTime(runAt),
    status: "pending",
    attempts: 0,
    lastError: null,
    createdAt: isoTime(new Date()),
    claimedBy: null,
    leaseUntil: null,
  });
}

/** True while the job runs its last try: a handler that keeps a record of failures (webhooks) counts it as given up. */
export function isLastAttempt(job: JobRow): boolean {
  return job.attempts >= MAX_ATTEMPTS;
}

/** Due pending jobs, and running ones whose run died (the lease ended). */
async function claimDueJobs(db: Db, runId: string, now: Date): Promise<JobRow[]> {
  const nowText = isoTime(now);
  const isDue = and(eq(jobs.status, "pending"), lte(jobs.runAt, nowText));
  const wasAbandoned = and(eq(jobs.status, "running"), lte(jobs.leaseUntil, nowText));
  const due = db.select({ id: jobs.id }).from(jobs).where(or(isDue, wasAbandoned)).orderBy(asc(jobs.runAt)).limit(JOBS_PER_RUN);
  return db
    .update(jobs)
    .set({
      status: "running",
      claimedBy: runId,
      leaseUntil: isoTime(minutesFrom(now, LEASE_MINUTES)),
      attempts: sql`${jobs.attempts} + 1`,
    })
    .where(inArray(jobs.id, due))
    .returning();
}

type JobOutcome = Pick<JobRow, "status" | "lastError"> & Partial<Pick<JobRow, "runAt">>;

/** Lets go of the claim. A run whose claim was taken over (its lease ran out) changes nothing. */
async function finish(db: Db, job: JobRow, runId: string, outcome: JobOutcome): Promise<void> {
  await db
    .update(jobs)
    .set({ ...outcome, claimedBy: null, leaseUntil: null })
    .where(and(eq(jobs.id, job.id), eq(jobs.claimedBy, runId)));
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

function retryTime(job: JobRow, now: Date): Date {
  const delay = RETRY_DELAYS_MINUTES[job.attempts - 1];
  return minutesFrom(now, delay);
}

async function runOne(db: Db, env: Env, job: JobRow, runId: string, handlers: Record<string, JobHandler>, now: Date): Promise<void> {
  // Runs that died part-way count as tries too.
  if (job.attempts > MAX_ATTEMPTS) {
    await finish(db, job, runId, { status: "dead", lastError: job.lastError ?? "Its runs kept stopping before they finished." });
    return;
  }
  const handler = handlers[job.kind];
  if (!handler) {
    await finish(db, job, runId, { status: "dead", lastError: `No handler for jobs of kind "${job.kind}".` });
    return;
  }
  try {
    await handler(db, env, job);
    await finish(db, job, runId, { status: "done", lastError: null });
  } catch (error) {
    if (isLastAttempt(job)) {
      await finish(db, job, runId, { status: "dead", lastError: describeError(error) });
      return;
    }
    await finish(db, job, runId, { status: "pending", lastError: describeError(error), runAt: isoTime(retryTime(job, now)) });
  }
}

export async function runDueJobs(db: Db, env: Env, handlers: Record<string, JobHandler>, now: Date): Promise<void> {
  const runId = newId("run");
  const claimed = await claimDueJobs(db, runId, now);
  for (const job of claimed) {
    await runOne(db, env, job, runId, handlers, now);
  }
}

/** The hourly sweep: deletes jobs that finished more than a day ago, so their payloads don't pile up. */
export async function deleteFinishedJobs(db: Db, now: Date): Promise<void> {
  const cutoff = isoTime(minutesFrom(now, -DONE_JOB_KEEP_MINUTES));
  await db.delete(jobs).where(and(eq(jobs.status, "done"), lte(jobs.runAt, cutoff)));
}
