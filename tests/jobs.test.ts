import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { jobs } from "../src/worker/db/schema";
import { enqueueJob, runDueJobs, type JobHandler } from "../src/worker/jobs/run-jobs";
import { addWorkspace, db } from "./support/world";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

async function onlyJobOf(workspaceId: string) {
  const rows = await db.select().from(jobs).where(eq(jobs.workspaceId, workspaceId));
  return rows[0];
}

describe("background jobs", () => {
  it("run when due and are marked done", async () => {
    const workspaceId = await addWorkspace();
    const seen: unknown[] = [];
    const handlers: Record<string, JobHandler> = {
      "test.record": async (_db, _env, job) => {
        seen.push(job.payload);
      },
    };
    const now = new Date();
    await enqueueJob(db, workspaceId, "test.record", { ticketId: "tk_1" }, now);
    await runDueJobs(db, env, handlers, now);
    expect(seen).toEqual([{ ticketId: "tk_1" }]);
    expect((await onlyJobOf(workspaceId)).status).toBe("done");
  });

  it("wait while not due, and are tried again later when they fail", async () => {
    const workspaceId = await addWorkspace();
    const handlers: Record<string, JobHandler> = {
      "test.fail": async () => {
        throw new Error("Provider unavailable");
      },
    };
    const now = new Date();
    await enqueueJob(db, workspaceId, "test.fail", {}, new Date(now.getTime() + 60_000));
    await runDueJobs(db, env, handlers, now);
    expect((await onlyJobOf(workspaceId)).attempts).toBe(0);

    const later = new Date(now.getTime() + 120_000);
    await runDueJobs(db, env, handlers, later);
    const job = await onlyJobOf(workspaceId);
    expect(job).toMatchObject({ status: "pending", attempts: 1, lastError: "Provider unavailable" });
    expect(job.runAt > later.toISOString()).toBe(true);
  });

  it("wait longer before each retry, then go dead after the last try", async () => {
    const workspaceId = await addWorkspace();
    let runs = 0;
    const handlers: Record<string, JobHandler> = {
      "test.backoff": async () => {
        runs += 1;
        throw new Error("Still down");
      },
    };
    let now = new Date();
    await enqueueJob(db, workspaceId, "test.backoff", {}, now);
    const waits: number[] = [];
    for (let attempt = 1; attempt <= 6; attempt += 1) {
      await runDueJobs(db, env, handlers, now);
      const job = await onlyJobOf(workspaceId);
      if (job.status === "pending") {
        // The run's clock moves on from `now` by the milliseconds the run itself took.
        waits.push(Math.round((Date.parse(job.runAt) - now.getTime()) / MINUTE_MS));
        now = new Date(job.runAt);
      }
    }
    expect(waits).toEqual([1, 5, 30, 120, 480]);
    expect(await onlyJobOf(workspaceId)).toMatchObject({ status: "dead", attempts: 6, lastError: "Still down" });

    await runDueJobs(db, env, handlers, new Date(now.getTime() + DAY_MS));
    expect(runs).toBe(6);
  });

  it("run once when two cron runs overlap", async () => {
    const workspaceId = await addWorkspace();
    let runs = 0;
    const handlers: Record<string, JobHandler> = {
      "test.slow": async () => {
        runs += 1;
        await new Promise((resolve) => setTimeout(resolve, 20));
      },
    };
    const now = new Date();
    await enqueueJob(db, workspaceId, "test.slow", {}, now);
    await Promise.all([runDueJobs(db, env, handlers, now), runDueJobs(db, env, handlers, now), runDueJobs(db, env, handlers, now)]);
    expect(runs).toBe(1);
    expect((await onlyJobOf(workspaceId)).status).toBe("done");
  });

  it("are claimed again when the run that held them died, and the old run can't finish them", async () => {
    const workspaceId = await addWorkspace();
    const now = new Date();
    await enqueueJob(db, workspaceId, "test.record", {}, now);
    // A run claimed the job and then stopped, leaving it running under its claim.
    await db
      .update(jobs)
      .set({ status: "running", claimedBy: "run_dead", leaseUntil: now.toISOString(), attempts: 1 })
      .where(eq(jobs.workspaceId, workspaceId));

    let runs = 0;
    const handlers: Record<string, JobHandler> = {
      "test.record": async () => {
        runs += 1;
      },
    };
    await runDueJobs(db, env, handlers, new Date(now.getTime() + MINUTE_MS));
    expect(runs).toBe(1);
    expect(await onlyJobOf(workspaceId)).toMatchObject({ status: "done", attempts: 2, claimedBy: null });
  });

  it("go dead when no handler knows their kind", async () => {
    const workspaceId = await addWorkspace();
    const now = new Date();
    await enqueueJob(db, workspaceId, "test.unknown", {}, now);
    await runDueJobs(db, env, {}, now);
    expect(await onlyJobOf(workspaceId)).toMatchObject({ status: "dead", lastError: 'No handler for jobs of kind "test.unknown".' });
  });

  it("are skipped when their claim was taken over while they waited in the run", async () => {
    const workspaceId = await addWorkspace();
    const now = new Date();
    await enqueueJob(db, workspaceId, "test.first", {}, new Date(now.getTime() - 1));
    await enqueueJob(db, workspaceId, "test.second", {}, now);
    const ran: string[] = [];
    const handlers: Record<string, JobHandler> = {
      // While the first job runs, the second one's lease runs out and another run claims it.
      "test.first": async () => {
        ran.push("first");
        await db.update(jobs).set({ claimedBy: "run_other" }).where(eq(jobs.kind, "test.second"));
      },
      "test.second": async () => {
        ran.push("second");
      },
    };
    await runDueJobs(db, env, handlers, now);
    expect(ran).toEqual(["first"]);
    const [second] = await db.select().from(jobs).where(eq(jobs.kind, "test.second"));
    expect(second).toMatchObject({ status: "running", claimedBy: "run_other" });
  });

  it("start nothing more once the run has used its time, and hand the rest back untried", async () => {
    const workspaceId = await addWorkspace();
    const now = new Date();
    await enqueueJob(db, workspaceId, "test.slow", {}, new Date(now.getTime() - 1));
    await enqueueJob(db, workspaceId, "test.waiting", {}, now);
    let clockMs = Date.now();
    const clock = vi.spyOn(Date, "now").mockImplementation(() => clockMs);
    const ran: string[] = [];
    const handlers: Record<string, JobHandler> = {
      "test.slow": async () => {
        ran.push("slow");
        clockMs += 6 * MINUTE_MS;
      },
      "test.waiting": async () => {
        ran.push("waiting");
      },
    };
    try {
      await runDueJobs(db, env, handlers, now);
    } finally {
      clock.mockRestore();
    }
    expect(ran).toEqual(["slow"]);
    const [waiting] = await db.select().from(jobs).where(eq(jobs.kind, "test.waiting"));
    expect(waiting).toMatchObject({ status: "pending", attempts: 0, claimedBy: null, leaseUntil: null });
  });

  it("take at most ten of one workspace's jobs per run, so another workspace's job isn't held up", async () => {
    const busyWorkspaceId = await addWorkspace();
    const quietWorkspaceId = await addWorkspace();
    const now = new Date();
    for (let index = 0; index < 40; index++) {
      await enqueueJob(db, busyWorkspaceId, "test.count", {}, new Date(now.getTime() - 60_000));
    }
    await enqueueJob(db, quietWorkspaceId, "test.count", {}, now);
    const handlers: Record<string, JobHandler> = { "test.count": async () => {} };
    await runDueJobs(db, env, handlers, now);
    const busyDone = await db.select().from(jobs).where(eq(jobs.workspaceId, busyWorkspaceId));
    expect(busyDone.filter((job) => job.status === "done")).toHaveLength(10);
    expect((await onlyJobOf(quietWorkspaceId)).status).toBe("done");
  });
});
