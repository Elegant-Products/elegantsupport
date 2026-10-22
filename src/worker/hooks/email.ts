import type { Id } from "../../shared/types";
import type { Db } from "../db/client";

/**
 * Outbound email, called by other areas. Owned by the email area, which
 * replaces these bodies; everyone else only calls them.
 */

/** Sends an agent's reply on an email ticket: their name, the mailbox's address, the signature, threading headers and attachments. */
export async function sendReplyEmail(_env: Env, _db: Db, _workspaceId: Id, _ticketId: Id, _messageId: Id): Promise<void> {
  // Filled in by the owning area.
}

export interface SystemEmail {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/** Sends account email that isn't part of a conversation: password reset, invites, email change. */
export async function sendSystemEmail(_env: Env, _email: SystemEmail): Promise<void> {
  // Filled in by the owning area.
}
