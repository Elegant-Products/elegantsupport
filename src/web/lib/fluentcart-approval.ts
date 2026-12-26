import { approvalScreenUrl, type ApprovalAnswer } from "../../shared/fluentcart-approval";
import type { Id } from "../../shared/types";

/**
 * This tab's side of approving FluentCart in WordPress (shared/fluentcart-approval.ts).
 * What was asked for is kept in the tab until it is saved. An answer that doesn't match it
 * is somebody else's link, and nothing is saved from it.
 */

const RETURN_PATH = "/connect-fluentcart";
const STORAGE_KEY = "elegantsupport:fluentcart-approval";

export interface PendingApproval {
  /** Random, and returned by WordPress inside the address. */
  state: string;
  workspaceId: Id;
  /** As the person typed it. The site_url WordPress returns is never used. */
  storeUrl: string;
}

/** Remembers what is being asked and gives the address of WordPress's screen to open. */
export function prepareApproval(approvalUrl: string, workspace: { id: Id; name: string }, storeUrl: string): string {
  const pending: PendingApproval = { state: crypto.randomUUID(), workspaceId: workspace.id, storeUrl };
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(pending));
  return approvalScreenUrl(approvalUrl, `${window.location.origin}${RETURN_PATH}`, pending.state, workspace.name);
}

export function readPendingApproval(): PendingApproval | null {
  const saved = sessionStorage.getItem(STORAGE_KEY);
  if (saved === null) {
    return null;
  }
  return JSON.parse(saved) as PendingApproval;
}

export function forgetPendingApproval(): void {
  sessionStorage.removeItem(STORAGE_KEY);
}

/** Takes the password out of the address bar and this tab's history. */
export function clearAnswerFromAddress(answer: ApprovalAnswer): void {
  const address = `${RETURN_PATH}?state=${encodeURIComponent(answer.state)}`;
  window.history.replaceState(window.history.state, "", address);
}
