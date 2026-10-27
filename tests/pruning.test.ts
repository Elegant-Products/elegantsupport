import { eq, inArray } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { jobs, notifications, outbox, passwordResets, ratingRequests, sessions, signInFailures, widgetChatSessions } from "../src/worker/db/schema";
import { pruneOldRows } from "../src/worker/domain/pruning";
import { newId } from "../src/worker/lib/ids";
import { addAgent, addTicket, addWorkspace, db } from "./support/world";

const DAY_MS = 24 * 60 * 60_000;
const NOW = new Date();

function daysFromNow(days: number): string {
  return new Date(NOW.getTime() + days * DAY_MS).toISOString();
}

describe("the daily pruning sweep", () => {
  it("deletes expired tokens and sessions, and keeps the ones still working", async () => {
    const workspaceId = await addWorkspace();
    const agent = await addAgent(workspaceId);
    const ticketId = await addTicket(workspaceId);
    const base = { userId: agent.userId, createdAt: daysFromNow(-40) };
    await db.insert(sessions).values([
      { id: "ses_expired", tokenHash: newId("h"), workspaceId, ...base, expiresAt: daysFromNow(-1) },
      { id: "ses_working", tokenHash: newId("h"), workspaceId, ...base, expiresAt: daysFromNow(1) },
    ]);
    await db.insert(passwordResets).values([
      { id: "reset_expired", tokenHash: newId("h"), ...base, expiresAt: daysFromNow(-1), usedAt: null },
      // Its email never went, so it has no token yet: it still goes once expired.
      { id: "reset_expired_unsent", tokenHash: null, ...base, expiresAt: daysFromNow(-1), usedAt: null },
      { id: "reset_working", tokenHash: newId("h"), ...base, expiresAt: daysFromNow(1), usedAt: null },
    ]);
    await db.insert(widgetChatSessions).values([
      { tokenHash: "chat_expired", workspaceId, ticketId, createdAt: base.createdAt, expiresAt: daysFromNow(-1) },
      { tokenHash: "chat_working", workspaceId, ticketId, createdAt: base.createdAt, expiresAt: daysFromNow(1) },
    ]);
    await db.insert(ratingRequests).values([
      { id: "rate_expired", workspaceId, ticketId, tokenHash: newId("h"), createdAt: base.createdAt, expiresAt: daysFromNow(-1) },
      { id: "rate_working", workspaceId, ticketId, tokenHash: newId("h"), createdAt: base.createdAt, expiresAt: daysFromNow(1) },
    ]);

    await pruneOldRows(db, NOW);

    const sessionIds = (
      await db
        .select({ id: sessions.id })
        .from(sessions)
        .where(inArray(sessions.id, ["ses_expired", "ses_working"]))
    ).map((row) => row.id);
    expect(sessionIds).toEqual(["ses_working"]);
    const resetIds = (await db.select().from(passwordResets).where(eq(passwordResets.userId, agent.userId))).map((row) => row.id);
    expect(resetIds).toEqual(["reset_working"]);
    const chatHashes = (await db.select().from(widgetChatSessions).where(eq(widgetChatSessions.ticketId, ticketId))).map((row) => row.tokenHash);
    expect(chatHashes).toEqual(["chat_working"]);
    const ratingIds = (await db.select().from(ratingRequests).where(eq(ratingRequests.ticketId, ticketId))).map((row) => row.id);
    expect(ratingIds).toEqual(["rate_working"]);
  });

  it("deletes records past their retention (done jobs and outbox mail after 7 days, dead jobs after 30) and keeps the newer ones, unfinished jobs and unread notifications", async () => {
    const workspaceId = await addWorkspace();
    const agent = await addAgent(workspaceId);
    const ticketId = await addTicket(workspaceId);
    await db.insert(signInFailures).values([
      { id: "fail_old", email: "a@example.com", ipAddress: null, createdAt: daysFromNow(-2) },
      { id: "fail_new", email: "a@example.com", ipAddress: null, createdAt: daysFromNow(0) },
    ]);
    const job = { workspaceId, kind: "test.prune", payload: {}, attempts: 1, lastError: null, claimedBy: null, leaseUntil: null, createdAt: daysFromNow(-40) };
    await db.insert(jobs).values([
      { id: "job_done_old", ...job, status: "done", runAt: daysFromNow(-8) },
      { id: "job_done_new", ...job, status: "done", runAt: daysFromNow(-6) },
      { id: "job_dead_old", ...job, status: "dead", runAt: daysFromNow(-31) },
      { id: "job_dead_new", ...job, status: "dead", runAt: daysFromNow(-8) },
      { id: "job_pending_old", ...job, status: "pending", runAt: daysFromNow(-40) },
    ]);
    const mail = {
      workspaceId,
      fromAddress: "a@example.com",
      toAddress: "b@example.com",
      replyTo: null,
      subject: "Hi",
      textBody: "Hi",
      htmlBody: null,
      headers: {},
      attachments: [],
    };
    await db.insert(outbox).values([
      { id: "out_old", ...mail, createdAt: daysFromNow(-8) },
      { id: "out_new", ...mail, createdAt: daysFromNow(-6) },
    ]);
    const notification = { workspaceId, agentId: agent.agentId, kind: "customer_message" as const, ticketId, title: "Marco replied", body: "Thanks" };
    await db.insert(notifications).values([
      { id: "nt_read_old", ...notification, read: true, createdAt: daysFromNow(-91) },
      { id: "nt_unread_old", ...notification, read: false, createdAt: daysFromNow(-91) },
      { id: "nt_read_new", ...notification, read: true, createdAt: daysFromNow(-1) },
    ]);

    await pruneOldRows(db, NOW);

    const failureIds = (await db.select().from(signInFailures).where(eq(signInFailures.email, "a@example.com"))).map((row) => row.id);
    expect(failureIds).toEqual(["fail_new"]);
    const jobIds = (await db.select().from(jobs).where(eq(jobs.kind, "test.prune"))).map((row) => row.id).sort();
    expect(jobIds).toEqual(["job_dead_new", "job_done_new", "job_pending_old"]);
    const outboxIds = (await db.select().from(outbox).where(eq(outbox.workspaceId, workspaceId))).map((row) => row.id).sort();
    expect(outboxIds).toEqual(["out_new"]);
    const notificationIds = (await db.select().from(notifications).where(eq(notifications.agentId, agent.agentId))).map((row) => row.id).sort();
    expect(notificationIds).toEqual(["nt_read_new", "nt_unread_old"]);
  });

  it("deletes more rows than one round takes", async () => {
    const statements = [];
    for (let index = 0; index < 1500; index++) {
      statements.push(db.insert(signInFailures).values({ id: `fail_bulk_${index}`, email: "bulk@example.com", ipAddress: null, createdAt: daysFromNow(-3) }));
    }
    const [first, ...rest] = statements;
    await db.batch([first, ...rest]);
    await pruneOldRows(db, NOW);
    expect(await db.select().from(signInFailures).where(eq(signInFailures.email, "bulk@example.com"))).toEqual([]);
  });
});
