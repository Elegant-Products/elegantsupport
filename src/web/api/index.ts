import type { ApiClient } from "./client";
import { createMockApi } from "./mock/mock-api";

/**
 * The one place that decides which backend the dashboard talks to.
 * The dummy frontend uses the in-memory mock; the Worker-backed client
 * replaces this line when the backend is built.
 */
export const api: ApiClient = createMockApi();

/**
 * Where the browser loads an attachment's file from. Every thumbnail, preview
 * and download takes its address from here. The backend will serve the file
 * from our own R2-backed endpoint, never from a URL the customer sent.
 */
export { attachmentUrl } from "./mock/attachments";

export { ApiError } from "./client";
export type {
  ApiClient,
  AcceptInviteInput,
  TicketPatch,
  KbArticleInput,
  AiSettingsInput,
  TeamInput,
  NewConversationInput,
  ConversationRecipient,
} from "./client";
