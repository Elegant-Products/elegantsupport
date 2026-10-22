import { HELP_CENTRE_ROUTE } from "../../shared/help-centre";
import type { HelpCentreSettings } from "../../shared/types";
import type { ApiClient } from "./client";
import { createHttpApi } from "./http/create-http-api";
import { attachmentUrl as httpAttachmentUrl } from "./http/files";
import type { Attachment } from "../../shared/types";

/**
 * The one place that decides which backend the dashboard talks to: the in-memory
 * mock (the default, until the Worker covers everything) or the Worker's API.
 * VITE_API=http picks the Worker; see the README.
 *
 * The mock is imported only when it's chosen. VITE_API is fixed at build time, so
 * a build for the Worker drops the mock and its demo data from the bundle.
 */
export const usesMockApi = import.meta.env.VITE_API !== "http";

async function createApi(): Promise<ApiClient> {
  if (usesMockApi) {
    const mock = await import("./mock/mock-api");
    return mock.createMockApi();
  }
  return createHttpApi();
}

export const api: ApiClient = await createApi();

const mockFiles = usesMockApi ? await import("./mock/attachments") : null;

/**
 * Where the browser loads an attachment's file from. Every thumbnail, preview
 * and download takes its address from here: the Worker's own R2-backed route,
 * never a URL the customer sent, or the mock's demo files.
 */
export function attachmentUrl(attachment: Attachment): string {
  if (mockFiles) {
    return mockFiles.attachmentUrl(attachment);
  }
  return httpAttachmentUrl(attachment);
}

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
export type { ApiClient } from "./client";
export type { AcceptInviteInput, ProfilePatch, TeamInput, KbArticleInput, AiSettingsInput, HelpCentreSettingsInput } from "../../shared/types";
