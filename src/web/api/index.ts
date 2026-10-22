import type { ApiClient } from "./client";
import { createHttpApi } from "./http/create-http-api";
import { createMockApi } from "./mock/mock-api";
import { attachmentUrl as mockAttachmentUrl } from "./mock/attachments";
import { attachmentUrl as httpAttachmentUrl } from "./http/files";
import type { Attachment } from "../../shared/types";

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
 * and download takes its address from here: the Worker's own R2-backed route,
 * never a URL the customer sent, or the mock's demo files.
 */
export function attachmentUrl(attachment: Attachment): string {
  if (usesMockApi) {
    return mockAttachmentUrl(attachment);
  }
  return httpAttachmentUrl(attachment);
}

/**
 * The address the dashboard opens for a page of the public help centre.
 * Production links to the workspace's help-centre host; the dummy serves the
 * help centre at /help in this app, so the mock links there. Both backends use
 * the mock's link until the help centre is built on the server.
 */
export { helpCentreHref } from "./mock/help-centre";

export { ApiError } from "./client";
export type { ApiClient, AcceptInviteInput, KbArticleInput, AiSettingsInput, TeamInput, HelpCentreSettingsInput, ProfilePatch } from "./client";
