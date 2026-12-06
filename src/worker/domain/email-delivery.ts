import { and, eq } from "drizzle-orm";
import type { Id } from "../../shared/types";
import type { Db } from "../db/client";
import { messages } from "../db/schema";
import { getOutboundEmailPolicy } from "../extensions";
import { publishLiveEvent } from "../hooks/realtime";

/**
 * Whether an email reply reached the customer, kept on the reply itself
 * (messages.delivery_status) so the thread can say "Not delivered" and why:
 * - sent: Postmark took it (or, without a Postmark token, the outbox did);
 * - failed: Postmark refused it, the job sending it ran out of tries, or Postmark's
 *   webhook later reported a bounce or spam complaint (routes/postmark-events.ts).
 */

/** Postmark's bounce types that mean the email didn't arrive and won't (its Bounce API's "Bounce types" table). */
const UNDELIVERED_BOUNCE_TYPES = new Set(["HardBounce", "BadEmailAddress", "SpamComplaint", "ManuallyDeactivated", "Blocked", "DMARCPolicy"]);

export async function recordReplySent(db: Db, workspaceId: Id, messageId: Id, providerMessageId: string | null): Promise<void> {
  await db
    .update(messages)
    .set({ deliveryStatus: "sent", deliveryProblem: null, providerMessageId })
    .where(and(eq(messages.workspaceId, workspaceId), eq(messages.id, messageId)));
}

/** Marks the reply as not delivered, with the provider's reason, and refreshes the ticket on open dashboards. */
export async function recordReplyNotDelivered(env: Env, db: Db, workspaceId: Id, messageId: Id, problem: string): Promise<void> {
  const [updated] = await db
    .update(messages)
    .set({ deliveryStatus: "failed", deliveryProblem: problem })
    .where(and(eq(messages.workspaceId, workspaceId), eq(messages.id, messageId)))
    .returning({ ticketId: messages.ticketId });
  if (updated) {
    await publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId: updated.ticketId });
  }
}

/** The fields of Postmark's bounce and spam complaint webhooks this reads. */
export interface PostmarkDeliveryEvent {
  RecordType: string;
  Type: string;
  /** The MessageID Postmark answered when the email was sent. */
  MessageID: string;
  Description: string;
}

/**
 * A bounce or spam complaint from Postmark's webhook. One that means the reply didn't
 * arrive marks it failed, and is counted against its workspace by the host's outbound
 * email policy (extensions.ts); anything else (a soft bounce, an auto-responder, an email
 * that isn't a reply, like a password reset) is ignored.
 */
export async function recordPostmarkEvent(env: Env, db: Db, event: PostmarkDeliveryEvent): Promise<void> {
  const isBounceOrComplaint = event.RecordType === "Bounce" || event.RecordType === "SpamComplaint";
  if (!isBounceOrComplaint || !UNDELIVERED_BOUNCE_TYPES.has(event.Type)) {
    return;
  }
  const reply = await db.query.messages.findFirst({
    where: eq(messages.providerMessageId, event.MessageID),
    columns: { id: true, workspaceId: true },
  });
  if (!reply) {
    return;
  }
  await recordReplyNotDelivered(env, db, reply.workspaceId, reply.id, event.Description);
  const isSpamComplaint = event.RecordType === "SpamComplaint" || event.Type === "SpamComplaint";
  const reason = isSpamComplaint ? "spamComplaint" : "bounce";
  await getOutboundEmailPolicy().recordUndelivered(env, db, reply.workspaceId, reason, new Date());
}
