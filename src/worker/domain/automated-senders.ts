import { and, asc, eq, isNotNull, isNull, or } from "drizzle-orm";
import PostalMime from "postal-mime";
import type { Id } from "../../shared/types";
import type { Db } from "../db/client";
import { emailMessages, messages, tickets } from "../db/schema";

/**
 * Whether a customer is really a program: a report, an alert or a newsletter that
 * became a ticket. Told by the address, or by headers only bulk-mail services add.
 */

/** "noreply" and its spellings anywhere in the address's local part, as in forwarding-noreply@google.com. */
const NO_REPLY_ANYWHERE = /noreply|no-reply|donotreply|do-not-reply/;

/** Bounce and mail-system addresses, which start with these words. */
const MAIL_SYSTEM_AT_START = /^(mailer-daemon|postmaster|bounces?)([+._-]|$)/;

/** Addresses programs write from, though a person may read what is sent back to them. */
const NOTIFICATION_ADDRESS = /^(alerts?|notify|notifications?|newsletters?|digests?|automated|wordpress)([+._-]|$)/;

/** Mail services add these to what programs and mailing lists send; a person's own mail app doesn't. */
const BULK_MAIL_HEADERS = new Set(["feedback-id", "list-id", "list-unsubscribe"]);

/** Enough of an email to hold its headers, so a big one with files isn't read whole. */
const HEADER_BYTES = 256 * 1024;

function localPartOf(address: string): string {
  return address.split("@")[0].toLowerCase();
}

/** No-reply and bounce addresses: nobody reads what is sent to them. */
export function isUnreadAddress(address: string): boolean {
  const localPart = localPartOf(address);
  return NO_REPLY_ANYWHERE.test(localPart) || MAIL_SYSTEM_AT_START.test(localPart);
}

/**
 * The first email in the ticket that came from the customer's own address, or that started
 * the ticket for its Reply-To address, as kept in R2. Null when there is none.
 */
async function firstEmailKey(db: Db, workspaceId: Id, ticketId: Id, customerId: Id): Promise<string | null> {
  const [first] = await db
    .select({ storageKey: emailMessages.originalStorageKey })
    .from(emailMessages)
    .innerJoin(messages, eq(messages.id, emailMessages.messageId))
    .innerJoin(tickets, eq(tickets.id, emailMessages.ticketId))
    .where(
      and(
        eq(emailMessages.workspaceId, workspaceId),
        eq(emailMessages.ticketId, ticketId),
        eq(emailMessages.direction, "inbound"),
        isNotNull(emailMessages.originalStorageKey),
        eq(messages.authorId, customerId),
        or(isNull(messages.senderEmail), eq(tickets.customerFromReplyTo, true)),
      ),
    )
    .orderBy(asc(emailMessages.createdAt))
    .limit(1);
  return first?.storageKey ?? null;
}

async function hasBulkMailHeaders(env: Env, storageKey: string): Promise<boolean> {
  const object = await env.FILES.get(storageKey, { range: { offset: 0, length: HEADER_BYTES } });
  if (!object) {
    return false;
  }
  const email = await PostalMime.parse(await object.arrayBuffer());
  return email.headers.some((header) => BULK_MAIL_HEADERS.has(header.key));
}

export async function isAutomatedSender(env: Env, db: Db, workspaceId: Id, ticketId: Id, customer: { id: Id; email: string }): Promise<boolean> {
  if (isUnreadAddress(customer.email) || NOTIFICATION_ADDRESS.test(localPartOf(customer.email))) {
    return true;
  }
  const storageKey = await firstEmailKey(db, workspaceId, ticketId, customer.id);
  return storageKey !== null && (await hasBulkMailHeaders(env, storageKey));
}
