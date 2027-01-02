/// <reference path="./assets.d.ts" />
/// <reference path="./secrets.d.ts" />

/**
 * The Worker's import surface for a host, imported as "elegantsupport/worker". A host
 * like the cloud edition builds its own Worker from the open one: it registers its
 * seams from "elegantsupport/worker/extensions" (routes, member guards, permissions,
 * the inbound address plan), then calls createWorker() and exports the result and the
 * Durable Object. Its own routes are written with the pieces below, by the same
 * conventions as the open app's (src/worker/README.md). Never import paths inside src.
 */

// ---------- The Worker ----------
export { createWorker } from "./create-worker";
export { WorkspaceRealtime } from "./realtime/workspace-realtime";
export { forgetWorkspaceRealtime } from "./hooks/realtime";
export { deleteStoredFilesUnder } from "./domain/files";
export { workspaceStoragePrefix } from "./lib/storage-keys";
export type { AppEnv, SignedInMember } from "./env";

// ---------- The help centre ----------
export { helpCentreRobots } from "./help-centre/robots";

// ---------- Database ----------
export { openDb, runTogether, type Db, type Statement } from "./db/client";
export {
  agents,
  aiFirstAnswers,
  attachments,
  customers,
  jobs,
  mailboxes,
  messages,
  outbox,
  roles,
  sessions,
  tags,
  tickets,
  users,
  workspaces,
} from "./db/schema";
export { newWorkspaceStatements } from "./domain/new-workspace";
export { hasPermission, toRole, toWorkspace } from "./domain/workspace";
export { checkNameIsFree } from "./domain/names";
export { importConversation, IMPORTED_AUTHOR_ID, type ImportedConversation, type ImportedMessage, type ImportRecord } from "./domain/imported-conversations";
export type { IncomingFile } from "./domain/files";
export { htmlToText } from "./email/reply-text";
export { sendEmail } from "./email/send";

// ---------- The website widget ----------
export { readWidgetSettings, withScriptUrl } from "./domain/widget-settings";
export { widgetProgressOf, type WidgetProgress } from "./domain/widget-sites";
export { widgetSites } from "./db/schema";

// ---------- Trash and background jobs ----------
export type { TrashedRecord, TrashKindRules } from "./domain/trash";
export { enqueueJob, hasNoLiveJob, isLastAttempt, jobStatement, type JobHandler, type JobOwner, type JobRow } from "./jobs/run-jobs";

// ---------- The AI teammate (a host's own model source) ----------
export { aiUsage } from "./db/schema";
export { AiError } from "./ai/errors";
export type { AiCompletion, AiModel, AiRequest } from "./ai/model";
export { ownKeyModel } from "./ai/own-key";
export { anthropicModel } from "./ai/provider-anthropic";
export type { AiUsageRow } from "./ai/usage";
export type { StoredAiSettings } from "./domain/ai-settings";

// ---------- Secrets ----------
export { decryptSecret, encryptSecret } from "./lib/secret-box";

// ---------- Cloudflare Turnstile (a host's own forms, like the cloud's sign-up) ----------
export { installTurnstileKey, verifyTurnstile } from "./lib/turnstile";

// ---------- Auth ----------
export { requireMember, requirePermission, requireSession } from "./auth/middleware";
export { hashPassword } from "./auth/passwords";
export { hashToken, randomToken, sixDigitCode } from "./auth/tokens";
export { createSession, findSessionAccount, moveSession, type SessionAccount } from "./auth/sessions";
export { readSessionToken, setSessionCookie } from "./auth/session-cookie";

// ---------- Helpers ----------
export { appOrigin, ipAddressOf } from "./lib/app-url";
export { forbidden, notFound, RequestError } from "./lib/errors";
export { newId } from "./lib/ids";
export { isoTime } from "./lib/time";
export { jsonBody, queryParams } from "./lib/validation";
export { emailSchema, timezoneSchema } from "./lib/schemas";
