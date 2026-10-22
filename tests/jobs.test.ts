import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { jobs } from "../src/worker/db/schema";
import { enqueueJob, runDueJobs, type JobHandler } from "../src/worker/jobs/run-jobs";
import { addWorkspace, db } from "./support/world";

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
});
