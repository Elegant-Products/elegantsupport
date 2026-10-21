/**
 * Unsent replies, one per ticket, kept while the dashboard is open. Switching
 * to another ticket and back brings the half-written reply back; sending it
 * clears it. (Lost on reload; saving drafts to the server comes with the backend.)
 */

export type DraftMode = "reply" | "note";

interface Draft {
  body: string;
  mode: DraftMode;
}

const drafts = new Map<string, Draft>();

export function readDraft(ticketId: string): Draft {
  return drafts.get(ticketId) ?? { body: "", mode: "reply" };
}

export function saveDraft(ticketId: string, draft: Draft): void {
  if (draft.body === "") {
    drafts.delete(ticketId);
    return;
  }
  drafts.set(ticketId, draft);
}
