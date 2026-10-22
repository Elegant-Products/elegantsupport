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
 * The address the dashboard opens for a page of the public help centre.
 * Production links to the workspace's help-centre host; the dummy serves the
 * help centre at /help in this app, so the mock links there. Both backends use
 * the mock's link until the help centre is built on the server.
 */
export { helpCentreHref } from "./mock/help-centre";

export { ApiError } from "./client";
export type {
  ApiClient,
  BulkTicketChange,
  KbArticleInput,
  AiSettingsInput,
  NewConversationInput,
  ConversationRecipient,
  HelpCentreSettingsInput,
} from "./client";
export type { AcceptInviteInput, ProfilePatch, TeamInput } from "../../shared/types";
