import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Id } from "../../shared/types";
import { runTogether, type Db, type Statement } from "../db/client";
import { tickets } from "../db/schema";
import { notifyAgent, publishLiveEvent } from "../hooks/realtime";
import { enqueueJob, type JobHandler } from "../jobs/run-jobs";
import { selectTicketSummaries } from "./ticket-records";
import { statusColumns } from "./ticket-status";
import { addEvent } from "./thread";

/**
 * Snoozed tickets coming back: a job wakes each one when its time comes, or a
 * customer's reply brings it back sooner (customer-messages.ts). The job carries the
 * time it was set for, so a ticket snoozed again, or woken early, ignores the old job.
 */

export const SNOOZE_END_JOB = "snooze.end";

const snoozeEndPayload = z.object({ ticketId: z.string(), until: z.string() });

/** Queues the wake-up for a snooze. A time already past (a ticket restored from Trash late) wakes it on the next run. */
export async function scheduleSnoozeEnd(db: Db, workspaceId: Id, ticketId: Id, until: string, now: Date): Promise<void> {
  const runAt = new Date(Math.max(Date.parse(until), now.getTime()));
  await enqueueJob(db, workspaceId, SNOOZE_END_JOB, { ticketId, until }, runAt);
}

/** The ticket leaves Snoozed and returns to Open, and the thread says so. */
export function endSnooze(db: Db, workspaceId: Id, ticketId: Id, now: Date): Statement[] {
  const reopen = db
    .update(tickets)
    .set({ snoozedUntil: null, ...statusColumns("open", now) })
    .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId)));
  const event = addEvent(db, workspaceId, { ticketId, event: "snoozeEnded", authorId: "", authorName: "" }, now);
  return [reopen, ...event];
}

/** Wakes the ticket if it is still snoozed until the job's time and isn't in Trash; its assignee hears about it. */
export const endSnoozeJob: JobHandler = async (db, env, job) => {
  const { ticketId, until } = snoozeEndPayload.parse(job.payload);
  const [ticket] = await selectTicketSummaries(db, job.workspaceId, eq(tickets.id, ticketId));
  if (!ticket || ticket.trashedAt !== null || ticket.snoozedUntil !== until) {
    return;
  }
  await runTogether(db, endSnooze(db, job.workspaceId, ticketId, new Date()));
  if (ticket.assignee.kind === "agent") {
    await notifyAgent(env, db, job.workspaceId, {
      agentId: ticket.assignee.agentId,
      kind: "snooze_ended",
      ticketId,
      title: `${ticket.customerName}'s ticket is back from Snoozed`,
      body: ticket.subject,
    });
  }
  await publishLiveEvent(env, job.workspaceId, { type: "ticket_changed", ticketId });
};
