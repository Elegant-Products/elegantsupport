import { and, eq, gt, inArray, notExists, sql, type SQL } from "drizzle-orm";
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import type { Id } from "../../shared/types";
import { runTogether, type Db, type Statement } from "../db/client";
import { inOpenWorkspace } from "../db/open-workspaces";
import { jobs } from "../db/schema";
import { newId } from "../lib/ids";
import { isoTime, minutesFrom } from "../lib/time";

/**
 * Background jobs: rows in the jobs table, worked through by the once-a-minute cron.
 *
 * - Claiming is one UPDATE … WHERE id IN (SELECT …) RETURNING statement. D1 runs a
 *   database's writes one at a time, so a single statement is atomic: two cron runs
 *   that overlap can never claim the same job. The claim marks the job "running",
 *   stamps it with the run's own id (claimed_by) and a lease. One run takes at most
 *   JOBS_PER_WORKSPACE_PER_RUN jobs of any one workspace, so a workspace with a
 *   backlog can't hold up everyone else's.
 * - Right before a job runs, the run checks its claim again and renews the lease, in
 *   one statement: a job whose lease ran out while it waited (another run may have it
 *   by now) is skipped. The run stops starting jobs after RUN_BUDGET_MINUTES and hands
 *   back the ones it didn't start, so a job never waits in a run longer than its lease.
 * - Only the run that holds the claim may finish the job (the update checks
 *   claimed_by). A run that dies leaves the job "running"; once its lease ends, the
 *   next cron run claims it again.
 * - A job that fails waits longer before each retry (RETRY_DELAYS_MINUTES). After
 *   MAX_ATTEMPTS tries it is "dead": never run again, kept with its last error.
 * - Done and dead jobs are deleted by the daily pruning sweep (domain/pruning.ts).
 */

export type JobRow = typeof jobs.$inferSelect;
export type JobHandler = (db: Db, env: Env, job: JobRow) => Promise<void>;

const MINUTE_MS = 60_000;
const JOBS_PER_RUN = 25;
/** No workspace takes more than this many of a run's jobs. */
const JOBS_PER_WORKSPACE_PER_RUN = 10;
/** A run starts no job after this long; the rest go back for the next run. */
const RUN_BUDGET_MINUTES = 5;
/**
 * How long a claim holds. A job starts at most RUN_BUDGET_MINUTES after its claim, and
 * starting renews the lease, so one job has the full ten minutes: far more than the
 * longest handler needs (the AI teammate's 60-second call).
 */
const LEASE_MINUTES = 10;
/** How long to wait after the 1st, 2nd, … failed try. Six tries span about ten and a half hours. */
const RETRY_DELAYS_MINUTES = [1, 5, 30, 120, 480];
const MAX_ATTEMPTS = RETRY_DELAYS_MINUTES.length + 1;

export async function enqueueJob(db: Db, workspaceId: Id, kind: string, payload: unknown, runAt: Date): Promise<void> {
  await runTogether(db, [jobStatement(db, workspaceId, kind, payload, runAt)]);
}

/** A job's insert, for queueing many in one batch (runTogether) or with the change that queues it. */
export function jobStatement(db: Db, workspaceId: Id, kind: string, payload: unknown, runAt: Date): Statement {
  return db.insert(jobs).values({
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
/** Where to look for the background job that works on a record. */
export interface JobOwner {
  /** The job's kind, like DATA_EXPORT_JOB. */
  kind: string;
  /** The field of the job's payload that holds the record's id, like "exportId". */
  payloadIdKey: string;
  /** The record's own workspace and id columns, from the table the query reads. */
  workspaceId: AnySQLiteColumn;
  id: AnySQLiteColumn;
}

/**
 * A query condition: the record has no job left that could finish it, none pending or running.
 * A record still marked "running" that matches was left behind by a job that died after its
 * last try, so a sweep can end it. The data export and the cloud's importers share this.
 */
export function hasNoLiveJob(db: Db, owner: JobOwner): SQL {
  const liveJob = db
    .select({ id: jobs.id })
    .from(jobs)
    .where(
      and(
        eq(jobs.workspaceId, owner.workspaceId),
        eq(jobs.kind, owner.kind),
        inArray(jobs.status, ["pending", "running"]),
        sql`json_extract(${jobs.payload}, ${`$.${owner.payloadIdKey}`}) = ${owner.id}`,
      ),
    );
  return notExists(liveJob);
}

export function isLastAttempt(job: JobRow): boolean {
  return job.attempts >= MAX_ATTEMPTS;
}

/**
 * Due pending jobs, and running ones whose run died (the lease ended): the oldest first,
 * at most JOBS_PER_WORKSPACE_PER_RUN from each workspace. A closed workspace's jobs wait
 * until it opens again.
 */
async function claimDueJobs(db: Db, runId: string, now: Date): Promise<JobRow[]> {
  const nowText = isoTime(now);
  const due = sql`
    SELECT id FROM (
      SELECT ${jobs.id} AS id, ${jobs.runAt} AS run_at,
        ROW_NUMBER() OVER (PARTITION BY ${jobs.workspaceId} ORDER BY ${jobs.runAt}) AS place_in_workspace
      FROM ${jobs}
      WHERE ((${jobs.status} = 'pending' AND ${jobs.runAt} <= ${nowText})
         OR (${jobs.status} = 'running' AND ${jobs.leaseUntil} <= ${nowText}))
        AND ${inOpenWorkspace(jobs.workspaceId)}
    )
    WHERE place_in_workspace <= ${JOBS_PER_WORKSPACE_PER_RUN}
    ORDER BY run_at
    LIMIT ${JOBS_PER_RUN}`;
  return db
    .update(jobs)
    .set({
      status: "running",
      claimedBy: runId,
      leaseUntil: isoTime(minutesFrom(now, LEASE_MINUTES)),
      attempts: sql`${jobs.attempts} + 1`,
    })
    .where(sql`${jobs.id} IN (${due})`)
    .returning();
}

/**
 * Checks the claim is still this run's and its lease hasn't ended, and renews the lease
 * for the job about to run. False when the job must be left alone.
 */
async function startClaimedJob(db: Db, job: JobRow, runId: string, now: Date): Promise<boolean> {
  const started = await db
    .update(jobs)
    .set({ leaseUntil: isoTime(minutesFrom(now, LEASE_MINUTES)) })
    .where(and(eq(jobs.id, job.id), eq(jobs.status, "running"), eq(jobs.claimedBy, runId), gt(jobs.leaseUntil, isoTime(now))))
    .returning({ id: jobs.id });
  return started.length > 0;
}

/** Gives back a claimed job this run didn't start: pending again, its try not counted. */
async function release(db: Db, job: JobRow, runId: string): Promise<void> {
  await db
    .update(jobs)
    .set({ status: "pending", claimedBy: null, leaseUntil: null, attempts: sql`${jobs.attempts} - 1` })
    .where(and(eq(jobs.id, job.id), eq(jobs.claimedBy, runId)));
}

type JobOutcome = Pick<JobRow, "status" | "lastError"> & Partial<Pick<JobRow, "runAt">>;

/** Lets go of the claim. A run whose claim was taken over (its lease ran out) changes nothing. */
async function finish(db: Db, job: JobRow, runId: string, outcome: JobOutcome): Promise<void> {
  await db
    .update(jobs)
    .set({ ...outcome, claimedBy: null, leaseUntil: null })
    .where(and(eq(jobs.id, job.id), eq(jobs.claimedBy, runId)));
}

/** An error's message, as a job's last_error keeps it. */
export function describeError(error: unknown): string {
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
  if (!(await startClaimedJob(db, job, runId, now))) {
    return;
  }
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

/**
 * Runs the due jobs. `now` is when the run began; the clock moves on from it as the
 * run goes, so each job's lease and retry time are counted from when it ran.
 */
export async function runDueJobs(db: Db, env: Env, handlers: Record<string, JobHandler>, now: Date): Promise<void> {
  const runId = newId("run");
  const startedAtMs = Date.now();
  const claimed = await claimDueJobs(db, runId, now);
  for (const job of claimed) {
    const elapsedMs = Date.now() - startedAtMs;
    if (elapsedMs >= RUN_BUDGET_MINUTES * MINUTE_MS) {
      await release(db, job, runId);
      continue;
    }
    await runOne(db, env, job, runId, handlers, new Date(now.getTime() + elapsedMs));
  }
}
