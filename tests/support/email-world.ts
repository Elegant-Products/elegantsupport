import { env } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";
import type { Id } from "../../src/shared/types";
import { createSession, findSignedInMember } from "../../src/worker/auth/sessions";
import { mailboxes, tickets } from "../../src/worker/db/schema";
import { receiveEmail } from "../../src/worker/email/receive-email";
import type { SignedInMember } from "../../src/worker/env";
import { newId } from "../../src/worker/lib/ids";
import { db, type TestAgent } from "./world";

/**
 * Email for tests: raw messages built by hand, delivered the way Email Routing hands
 * them to the Worker's email handler, and the mailboxes they're addressed to.
 */

export interface TestMailbox {
  mailboxId: Id;
  supportAddress: string;
  inboundAddress: string;
}

/** A mailbox whose inbound address is unique to this test. */
export async function addMailbox(workspaceId: Id): Promise<TestMailbox> {
  const mailboxId = newId("mb");
  const supportAddress = `support-${mailboxId.slice(-6)}@acme.test`;
  const inboundAddress = `${mailboxId}@inbound.example.com`;
  await db.insert(mailboxes).values({
    id: mailboxId,
    workspaceId,
    name: "Support",
    supportAddress,
    forwardingAddress: inboundAddress,
    forwardingVerified: false,
    // Its address is unique to this test, so it can be the one confirmed mailbox that has it.
    supportAddressConfirmed: true,
    outboundStatus: "not_configured",
    createdAt: new Date().toISOString(),
  });
  return { mailboxId, supportAddress, inboundAddress };
}

export interface RawEmailInput {
  from: string;
  to: string;
  subject?: string;
  body?: string;
  messageId?: string;
  inReplyTo?: string;
  references?: string;
  /** Extra header lines, like "Auto-Submitted: auto-replied". */
  headers?: string[];
  attachment?: { fileName: string; contentType: string; base64: string };
}

/** An email as it travels: headers, a blank line, the body. With an attachment it's multipart/mixed. */
export function rawEmail(input: RawEmailInput): string {
  const lines = [
    `From: ${input.from}`,
    `To: ${input.to}`,
    `Subject: ${input.subject ?? "Checkout button stays greyed out"}`,
    "Date: Thu, 22 Oct 2026 10:00:00 +0000",
  ];
  if (input.messageId) {
    lines.push(`Message-ID: <${input.messageId}>`);
  }
  if (input.inReplyTo) {
    lines.push(`In-Reply-To: <${input.inReplyTo}>`);
  }
  if (input.references) {
    lines.push(`References: ${input.references}`);
  }
  lines.push(...(input.headers ?? []), "MIME-Version: 1.0");
  const body = input.body ?? "Hello, the checkout button stays greyed out.";
  if (!input.attachment) {
    lines.push("Content-Type: text/plain; charset=utf-8", "", body);
    return lines.join("\r\n");
  }
  const boundary = "test-boundary";
  lines.push(`Content-Type: multipart/mixed; boundary="${boundary}"`, "");
  lines.push(`--${boundary}`, "Content-Type: text/plain; charset=utf-8", "", body);
  lines.push(`--${boundary}`, `Content-Type: ${input.attachment.contentType}; name="${input.attachment.fileName}"`);
  lines.push(`Content-Disposition: attachment; filename="${input.attachment.fileName}"`, "Content-Transfer-Encoding: base64", "", input.attachment.base64);
  lines.push(`--${boundary}--`, "");
  return lines.join("\r\n");
}

export interface DeliveredEmail {
  rejectedWith: string | null;
}

/** Hands the email to the Worker as Email Routing would: the envelope, the raw stream, setReject. */
export async function deliver(raw: string, envelope: { from: string; to: string }): Promise<DeliveredEmail> {
  const delivered: DeliveredEmail = { rejectedWith: null };
  const bytes = new TextEncoder().encode(raw);
  const message = {
    from: envelope.from,
    to: envelope.to,
    raw: new Blob([bytes]).stream(),
    rawSize: bytes.byteLength,
    headers: new Headers(),
    setReject(reason: string) {
      delivered.rejectedWith = reason;
    },
    forward: async () => ({ messageId: "" }),
    reply: async () => ({ messageId: "" }),
  };
  await receiveEmail(message as unknown as ForwardableEmailMessage, env);
  return delivered;
}

/** A customer writes to the mailbox: the common case, in one call. */
export async function customerWrites(mailbox: TestMailbox, input: Partial<RawEmailInput> & { from: string }): Promise<DeliveredEmail> {
  const raw = rawEmail({ to: mailbox.supportAddress, ...input });
  const address = input.from.replace(/^.*</, "").replace(/>$/, "");
  return deliver(raw, { from: address, to: mailbox.inboundAddress });
}

export async function ticketsOf(workspaceId: Id): Promise<(typeof tickets.$inferSelect)[]> {
  return db.select().from(tickets).where(eq(tickets.workspaceId, workspaceId));
}

export async function ticketRow(workspaceId: Id, ticketId: Id): Promise<typeof tickets.$inferSelect> {
  const [row] = await db
    .select()
    .from(tickets)
    .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId)));
  return row;
}

/** The agent as the routes see them, for calling domain functions with a different env. */
export async function memberFor(agent: TestAgent): Promise<SignedInMember> {
  const now = new Date();
  const session = await createSession(db, agent.userId, agent.workspaceId, now);
  const member = await findSignedInMember(db, session.token, now);
  if (!member) {
    throw new Error("The test agent couldn't sign in.");
  }
  return member;
}

/** A 1×1 PNG. */
export const TINY_PNG_BASE64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

export function tinyPng(): Uint8Array {
  return Uint8Array.from(atob(TINY_PNG_BASE64), (character) => character.charCodeAt(0));
}
