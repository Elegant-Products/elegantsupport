import type { ApiClient } from "./client";
import { createMockApi } from "./mock/mock-api";

/**
 * The one place that decides which backend the dashboard talks to.
 * The dummy frontend uses the in-memory mock; the Worker-backed client
 * replaces this line when the backend is built.
 */
export const api: ApiClient = createMockApi();

export { ApiError } from "./client";
export type { ApiClient, TicketPatch, KbArticleInput, AiSettingsInput, TeamInput } from "./client";
