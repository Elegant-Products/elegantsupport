import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";
import type { Id } from "../../shared/types";
import type { Db } from "../db/client";
import { jobs } from "../db/schema";
import { newId } from "../lib/ids";
import { isoTime, minutesFrom } from "../lib/time";

/**
 * Background jobs: rows in the jobs table, worked through by the once-a-minute cron.
 * Taking a job pushes its run_at five minutes on, like a lease: an overlapping cron
 * run can't take it too, and a run that dies leaves it to be retried after that.
 */

export type JobRow = typeof jobs.$inferSelect;
export type JobHandler = (db: Db, env: Env, job: JobRow) => Promise<void>;

const JOBS_PER_RUN = 25;
const LEASE_MINUTES = 5;
const MAX_ATTEMPTS = 5;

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
  });
}

async function takeDueJobs(db: Db, now: Date): Promise<JobRow[]> {
  const due = db
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(eq(jobs.status, "pending"), lte(jobs.runAt, isoTime(now))))
    .orderBy(asc(jobs.runAt))
    .limit(JOBS_PER_RUN);
  return db
    .update(jobs)
    .set({ attempts: sql`${jobs.attempts} + 1`, runAt: isoTime(minutesFrom(now, LEASE_MINUTES)) })
    .where(inArray(jobs.id, due))
    .returning();
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

async function runOne(db: Db, env: Env, job: JobRow, handlers: Record<string, JobHandler>): Promise<void> {
  const handler = handlers[job.kind];
  if (!handler) {
    await db
      .update(jobs)
      .set({ status: "failed", lastError: `No handler for jobs of kind "${job.kind}".` })
      .where(eq(jobs.id, job.id));
    return;
  }
  try {
    await handler(db, env, job);
    await db.update(jobs).set({ status: "done", lastError: null }).where(eq(jobs.id, job.id));
  } catch (error) {
    // Left pending, it runs again when its lease ends, until it has had MAX_ATTEMPTS tries.
    const status = job.attempts >= MAX_ATTEMPTS ? "failed" : "pending";
    await db
      .update(jobs)
      .set({ status, lastError: describeError(error) })
      .where(eq(jobs.id, job.id));
  }
}

export async function runDueJobs(db: Db, env: Env, handlers: Record<string, JobHandler>, now: Date): Promise<void> {
  const taken = await takeDueJobs(db, now);
  for (const job of taken) {
    await runOne(db, env, job, handlers);
  }
}
