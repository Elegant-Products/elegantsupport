import { HELP_CENTRE_ROUTE } from "../../shared/help-centre";
import type { HelpCentreSettings } from "../../shared/types";
import type { ApiClient } from "./client";
import { createHttpApi } from "./http/create-http-api";
import { createMockApi } from "./mock/mock-api";

/**
 * The one place that decides which backend the dashboard talks to: the in-memory
 * mock (the default, until the Worker covers everything) or the Worker's API.
 * VITE_API=http picks the Worker; see the README.
 */
export const usesMockApi = import.meta.env.VITE_API !== "http";

function createApi(): ApiClient {
  if (usesMockApi) {
    return createMockApi();
  }
  return createHttpApi();
}

export const api: ApiClient = createApi();

/**
 * Where the browser loads an attachment's file from. Every thumbnail, preview
 * and download takes its address from here. The backend will serve the file
 * from our own R2-backed endpoint, never from a URL the customer sent. Until
 * the attachments work is built, both backends use the mock's address.
 */
export { attachmentUrl } from "./mock/attachments";

/**
 * The address the dashboard opens for a page of the public help centre, given
 * its path from helpCentrePaths: the help centre's own address from its
 * settings, where the Worker serves it. On the mock that address can be an
 * extension's custom domain with no server behind it, so the mock always
 * opens this install's /help.
 */
export function helpCentreHref(settings: HelpCentreSettings, path: string): string {
  if (usesMockApi) {
    return `${HELP_CENTRE_ROUTE}${path}`;
  }
  return `${settings.url}${path}`;
}

export { ApiError } from "./client";
export type { ApiClient, AcceptInviteInput, BulkTicketChange, TeamInput, NewConversationInput, ConversationRecipient, ProfilePatch } from "./client";
export type { KbArticleInput, AiSettingsInput, HelpCentreSettingsInput } from "../../shared/types";
