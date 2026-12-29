import type { Assignee, Attachment, Id, TicketStatus } from "../../../shared/types";
import type { PickedRecipient } from "./recipient-field";

/**
 * The uploaded files of unsent replies, one list per ticket, kept while the dashboard
 * is open. The words are saved on the server (use-reply-draft.ts); the files are lost
 * on reload.
 */
const draftFiles = new Map<Id, Attachment[]>();

export function readDraftFiles(ticketId: Id): Attachment[] {
  return draftFiles.get(ticketId) ?? [];
}

export function saveDraftFiles(ticketId: Id, files: Attachment[]): void {
  if (files.length === 0) {
    draftFiles.delete(ticketId);
    return;
  }
  draftFiles.set(ticketId, files);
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

/** Signing out forgets the files of unsent replies and the conversation being started, so the next person to sign in on this browser never sees them. */
export function clearAllDrafts(): void {
  draftFiles.clear();
  clearNewConversationDraft();
}
