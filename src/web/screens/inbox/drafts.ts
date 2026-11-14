import type { Assignee, Attachment, Id, TicketStatus } from "../../../shared/types";
import type { PickedRecipient } from "./recipient-field";

/**
 * Unsent replies, one per ticket, kept while the dashboard is open. Switching
 * to another ticket and back brings the half-written reply and its uploaded
 * files back; sending it clears it. (Lost on reload; saving drafts to the
 * server comes with the backend.)
 */

export type DraftMode = "reply" | "note";

interface Draft {
  body: string;
  mode: DraftMode;
  attachments: Attachment[];
}

const drafts = new Map<string, Draft>();

export function readDraft(ticketId: string): Draft {
  return drafts.get(ticketId) ?? { body: "", mode: "reply", attachments: [] };
}

export function saveDraft(ticketId: string, draft: Draft): void {
  if (draft.body === "" && draft.attachments.length === 0) {
    drafts.delete(ticketId);
    return;
  }
  drafts.set(ticketId, draft);
}

// ---------- The New conversation view ----------

/**
 * The conversation an agent is starting, kept the same way: leaving the New
 * conversation view and coming back brings it back; sending or discarding
 * clears it.
 */
export interface NewConversationDraft {
  recipient: PickedRecipient | null;
  /** Null until the agent picks one; the view shows the workspace's first mailbox. */
  mailboxId: Id | null;
  subject: string;
  body: string;
  attachments: Attachment[];
  /** The ticket's status once it's sent. */
  status: TicketStatus;
  /** Null until the agent picks someone; the view assigns it to them. */
  assignee: Assignee | null;
  tagIds: Id[];
}

function emptyNewConversation(): NewConversationDraft {
  return { recipient: null, mailboxId: null, subject: "", body: "", attachments: [], status: "pending", assignee: null, tagIds: [] };
}

let newConversationDraft: NewConversationDraft = emptyNewConversation();

export function readNewConversationDraft(): NewConversationDraft {
  return newConversationDraft;
}

export function saveNewConversationDraft(draft: NewConversationDraft): void {
  newConversationDraft = draft;
}

export function clearNewConversationDraft(): void {
  newConversationDraft = emptyNewConversation();
}

/** Signing out forgets every unsent reply and the conversation being started, so the next person to sign in on this browser never sees them. */
export function clearAllDrafts(): void {
  drafts.clear();
  clearNewConversationDraft();
}
