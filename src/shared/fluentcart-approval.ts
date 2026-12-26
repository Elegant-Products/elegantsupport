/**
 * Connecting FluentCart through WordPress's own Authorize Application screen. WordPress
 * makes an application password when the store's owner approves, and returns to the address
 * it was given with site_url, user_login and password added.
 *
 * That address ends in "#", so WordPress's script adds them after it, where browsers never
 * send them to a server. With JavaScript off in WordPress they come in the query instead.
 */

export interface ApprovalAnswer {
  /** What the return address carried, to match the answer to what was asked. */
  state: string;
  rejected: boolean;
  /** Empty when the answer has none: refused, or the address was already cleared. */
  username: string;
  password: string;
}

/** The address of WordPress's screen to open. `returnPage` is the page that reads the answer, without a query. */
export function approvalScreenUrl(approvalUrl: string, returnPage: string, state: string, workspaceName: string): string {
  const returnTo = `${returnPage}?state=${encodeURIComponent(state)}`;
  const screen = new URL(approvalUrl);
  screen.searchParams.set("app_name", `Elegant Support (${workspaceName})`);
  screen.searchParams.set("success_url", `${returnTo}#`);
  screen.searchParams.set("reject_url", `${returnTo}&rejected=1`);
  return screen.toString();
}

export function readApprovalAnswer(address: { search: string; hash: string }): ApprovalAnswer {
  const query = new URLSearchParams(address.search);
  const fragment = new URLSearchParams(address.hash.slice(1));
  return {
    state: query.get("state") ?? "",
    rejected: query.has("rejected"),
    username: fragment.get("user_login") ?? query.get("user_login") ?? "",
    password: fragment.get("password") ?? query.get("password") ?? "",
  };
}
