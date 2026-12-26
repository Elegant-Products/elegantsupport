import { siteHostnameOf, withAnswer, WORKSPACE_KEY_PARAM } from "../../shared/site-connection";
import type { Id, SiteConnectionDecision, SiteConnectionRequest, SiteConnectionWorkspace } from "../../shared/types";
import { runMemberGuards } from "../auth/member-guards";
import { findMemberships } from "../auth/memberships";
import type { Db } from "../db/client";
import type { SignedInMember } from "../env";
import { forbidden, RequestError } from "../lib/errors";
import { allowWidgetSite, isWidgetEnabled } from "./widget-settings";
import { hasPermission } from "./workspace";

/**
 * /connect-site: the WordPress plugin asks to show a workspace's chat widget on its site.
 * The person picks one of their workspaces and clicks Allow, which adds the site to that
 * workspace's allowed websites and sends the browser back with the widget's public key.
 * Nothing secret is made or returned.
 */

function siteOf(returnUrl: string): string {
  const site = siteHostnameOf(returnUrl);
  if (site === null) {
    throw new RequestError(400, "This site's address can't show the chat widget. It needs a website address like example.com.");
  }
  return site;
}

/** The site, and the workspaces the person may add it to: only those where they manage settings. */
export async function readSiteConnection(db: Db, member: SignedInMember, returnUrl: string): Promise<SiteConnectionRequest> {
  const site = siteOf(returnUrl);
  const workspaces: SiteConnectionWorkspace[] = [];
  for (const membership of await findMemberships(db, member.agent.userId)) {
    if (hasPermission(membership, "manageSettings")) {
      const { id, name } = membership.workspace;
      workspaces.push({ id, name, isCurrent: id === member.workspace.id, widgetEnabled: await isWidgetEnabled(db, id) });
    }
  }
  return { site, workspaces };
}

/**
 * Allow. The workspace may not be the one the session is in, so everything requireMember
 * and requirePermission check for that one is checked here for the chosen one.
 */
export async function allowSiteConnection(db: Db, member: SignedInMember, workspaceId: Id, returnUrl: string, now: Date): Promise<SiteConnectionDecision> {
  const site = siteOf(returnUrl);
  const memberships = await findMemberships(db, member.agent.userId);
  const chosen = memberships.find((membership) => membership.workspace.id === workspaceId);
  if (!chosen || !hasPermission(chosen, "manageSettings")) {
    throw forbidden();
  }
  await runMemberGuards(db, chosen, { isWrite: true, path: "/api/settings/widget" });
  const settings = await allowWidgetSite(db, workspaceId, site, now);
  return { redirectTo: withAnswer(returnUrl, WORKSPACE_KEY_PARAM, settings.embedKey) };
}
