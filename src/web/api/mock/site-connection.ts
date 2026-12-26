import { allowedDomainFor, siteHostnameOf, withAnswer, WORKSPACE_KEY_PARAM } from "../../../shared/site-connection";
import type { SiteConnectionDecision, SiteConnectionRequest, SiteWorkspace } from "../../../shared/types";
import { isAllowedHost } from "../../../shared/widget";
import { ApiError } from "../client";
import { store } from "./store";

/** /connect-site in the mock: one workspace, and Allow really adds the site to its allowed websites. */

function siteOf(returnUrl: string): string {
  const site = siteHostnameOf(returnUrl);
  if (site === null) {
    throw new ApiError("This site's address can't show the chat widget. It needs a website address like example.com.", 400);
  }
  return site;
}

export function getSiteConnection(returnUrl: string): SiteConnectionRequest {
  const { id, name } = store.workspace;
  return { site: siteOf(returnUrl), workspaces: [{ id, name, isCurrent: true, widgetEnabled: store.widgetSettings.enabled }] };
}

export function allowSiteConnection(returnUrl: string): SiteConnectionDecision {
  const site = siteOf(returnUrl);
  const { allowedDomains, embedKey } = store.widgetSettings;
  if (!isAllowedHost(site, allowedDomains)) {
    store.widgetSettings = { ...store.widgetSettings, allowedDomains: [...allowedDomains, allowedDomainFor(site)] };
  }
  return { redirectTo: withAnswer(returnUrl, WORKSPACE_KEY_PARAM, embedKey) };
}

/** The mock has one workspace, so any other key is a workspace the person was removed from. */
export function openSiteWorkspace(workspaceKey: string): SiteWorkspace {
  if (workspaceKey === store.widgetSettings.embedKey) {
    return { access: "opened", workspaceName: store.workspace.name, ownerNames: [], switched: false };
  }
  return { access: "removed", workspaceName: "Divi Vault", ownerNames: ["Asad"], switched: false };
}
