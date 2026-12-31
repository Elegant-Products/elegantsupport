import { and, eq, isNull, sql } from "drizzle-orm";
import type { Id, NotificationKind } from "../../shared/types";
import type { Db } from "../db/client";
import { jobs, tickets, ticketViews } from "../db/schema";
import { deliverSystemEmail } from "../hooks/email";
import { enqueueJob, type JobHandler } from "../jobs/run-jobs";
import { appOrigin } from "../lib/app-url";
import { escapeHtml, htmlButton } from "../lib/html";
import { minutesFrom } from "../lib/time";
import { findRecipient } from "./notifications";

/**
 * Alerts by email. The bell, the sound and push are instant; the email waits
 * EMAIL_DELAY_MINUTES and goes only if the alert hasn't been seen by then. Alerts about
 * the same ticket that come while an email waits join it, so the agent gets one email.
 */

export const NOTIFICATION_EMAIL_JOB = "email.notification";

const EMAIL_DELAY_MINUTES = 5;

export interface EmailAlert {
  kind: NotificationKind;
  title: string;
  body: string;
  createdAt: string;
}

interface NotificationEmailJob {
  agentId: Id;
  ticketId: Id;
  alerts: EmailAlert[];
}

export async function queueNotificationEmail(db: Db, workspaceId: Id, agentId: Id, ticketId: Id, alert: EmailAlert): Promise<void> {
  if (await joinWaitingEmail(db, workspaceId, agentId, ticketId, alert)) {
    return;
  }
  const payload: NotificationEmailJob = { agentId, ticketId, alerts: [alert] };
  await enqueueJob(db, workspaceId, NOTIFICATION_EMAIL_JOB, payload, minutesFrom(new Date(alert.createdAt), EMAIL_DELAY_MINUTES));
}

/** Adds the alert to the agent's waiting email about the ticket, in one statement so none is lost. False when no email waits. */
async function joinWaitingEmail(db: Db, workspaceId: Id, agentId: Id, ticketId: Id, alert: EmailAlert): Promise<boolean> {
  const joined = await db
    .update(jobs)
    .set({ payload: sql`json_insert(${jobs.payload}, '$.alerts[#]', json(${JSON.stringify(alert)}))` })
    .where(
      and(
        eq(jobs.workspaceId, workspaceId),
        eq(jobs.kind, NOTIFICATION_EMAIL_JOB),
        eq(jobs.status, "pending"),
        sql`json_extract(${jobs.payload}, '$.agentId') = ${agentId}`,
        sql`json_extract(${jobs.payload}, '$.ticketId') = ${ticketId}`,
      ),
    )
    .returning({ id: jobs.id });
  return joined.length > 0;
}

/** The job: emails the alerts that are still unseen, if any. */
export const sendNotificationEmail: JobHandler = async (db, env, job) => {
  const { workspaceId } = job;
  const { agentId, ticketId, alerts } = job.payload as NotificationEmailJob;
  const recipient = await findRecipient(db, workspaceId, agentId);
  const ticket = await db.query.tickets.findFirst({
    columns: { number: true, subject: true, assigneeKind: true },
    where: and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId), isNull(tickets.trashedAt)),
  });
  if (!recipient || !ticket) {
    return;
  }
  const views = await db.query.ticketViews.findMany({ where: and(eq(ticketViews.workspaceId, workspaceId), eq(ticketViews.ticketId, ticketId)) });
  const chatIsTaken = ticket.assigneeKind === "agent";

  const unseen: EmailAlert[] = [];
  for (const alert of alerts) {
    if (!isSeen(alert, agentId, views, chatIsTaken)) {
      unseen.push(alert);
    }
  }
  if (unseen.length === 0) {
    return;
  }
  const subject = unseen[unseen.length - 1].title;
  const email = alertEmail(alertsAsText(unseen), `#${ticket.number}: ${ticket.subject}`, `${appOrigin(env)}/tickets/${ticketId}`);
  await deliverSystemEmail(env, db, { workspaceId, to: recipient.email, subject, ...email });
};

/** The link opens the ticket in whichever of the agent's workspaces it is in (web/screens/inbox/ticket-link-page.tsx). */
function alertEmail(alertText: string, ticketLine: string, ticketLink: string): { text: string; html: string } {
  const text = `${alertText}\n\n${ticketLine}\n\nOpen ticket: ${ticketLink}`;
  const html = `<div style="font-family:system-ui,sans-serif;font-size:14px;line-height:1.6;color:#18181b">
<p style="white-space:pre-wrap">${escapeHtml(alertText)}</p>
<p style="color:#71717a">${escapeHtml(ticketLine)}</p>
<p>${htmlButton(ticketLink, "Open ticket")}</p>
</div>`;
  return { text, html };
}

/**
 * A new chat is everyone's, so anyone opening or taking it is enough. Every other alert
 * is for one teammate, and only their own look at the ticket counts.
 */
function isSeen(alert: EmailAlert, agentId: Id, views: Array<typeof ticketViews.$inferSelect>, chatIsTaken: boolean): boolean {
  const isForEveryone = alert.kind === "chat_started";
  if (isForEveryone && chatIsTaken) {
    return true;
  }
  return views.some((view) => (isForEveryone || view.agentId === agentId) && view.viewedAt >= alert.createdAt);
}

/** One alert is its text alone, since the subject is its title. Several each start with their title. */
function alertsAsText(alerts: EmailAlert[]): string {
  if (alerts.length === 1) {
    return alerts[0].body;
  }
  const sections: string[] = [];
  for (const alert of alerts) {
    sections.push(`${alert.title}:\n${alert.body}`);
  }
  return sections.join("\n\n");
}
