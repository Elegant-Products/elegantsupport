import { and, eq, gt, sql } from "drizzle-orm";
import type { Id, SatisfactionSettings, StoredWidgetSettings, Workspace } from "../../shared/types";
import { hashToken, randomToken } from "../auth/tokens";
import type { Db, Statement } from "../db/client";
import { inOpenWorkspace } from "../db/open-workspaces";
import { widgetChatSessions, workspaces, workspaceSettings } from "../db/schema";
import { helpCentreTranslator } from "../help-centre/i18n";
import { RequestError } from "../lib/errors";
import { formsTurnstileKey, verifyTurnstile } from "../lib/turnstile";
import { readWidgetSettings } from "./widget-settings";
import { getWorkspaceById } from "./workspace";
import { readSettingsDocument } from "./workspace-settings";
import { isoTime } from "../lib/time";

/**
 * Who may use the widget's public endpoints: the embed key finds the workspace,
 * the page's Origin must be one of its allowed websites, and a started chat is
 * reached only with its session token.
 */

// ---------- The widget's settings ----------

export interface WidgetOwner {
  workspaceId: Id;
  settings: StoredWidgetSettings;
}

/**
 * The workspace whose widget has this embed key. The expression is the one the index
 * workspace_settings_embed_key is built on (migration 0016), so it is a lookup, not a scan.
 */
export function selectWorkspaceByEmbedKey(db: Db, embedKey: string) {
  return db
    .select({ workspaceId: workspaceSettings.workspaceId })
    .from(workspaceSettings)
    .where(
      and(
        eq(workspaceSettings.kind, "widget"),
        sql`json_extract(${workspaceSettings.value}, '$.embedKey') = ${embedKey}`,
        inOpenWorkspace(workspaceSettings.workspaceId),
      ),
    )
    .limit(1);
}

/** The workspace whose widget has this embed key, and its widget settings (read through widget-settings.ts, which owns them). */
export async function findWidgetByEmbedKey(db: Db, embedKey: string, now: Date): Promise<WidgetOwner> {
  const rows = await selectWorkspaceByEmbedKey(db, embedKey);
  const row = rows[0];
  if (!row) {
    throw new RequestError(404, "This widget isn't available. Check the install snippet under Settings → Website widget.");
  }
  return { workspaceId: row.workspaceId, settings: await readWidgetSettings(db, row.workspaceId, now) };
}

/** Ratings are off until the workspace has saved its satisfaction settings. Owned by the automations area; this only reads them. */
export async function findSatisfactionSettings(db: Db, workspaceId: Id): Promise<SatisfactionSettings | null> {
  return readSettingsDocument<SatisfactionSettings>(db, workspaceId, "satisfaction");
}

// ---------- Allowed websites ----------

function hostnameOf(origin: string): string | null {
  try {
    return new URL(origin).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/** The site itself or its www. address: "elegantproducts.ai" allows https://www.elegantproducts.ai too. Other subdomains are listed on their own. */
function isAllowedHost(hostname: string, allowedDomains: string[]): boolean {
  for (const domain of allowedDomains) {
    const allowed = domain.toLowerCase();
    if (hostname === allowed || hostname === `www.${allowed}`) {
      return true;
    }
  }
  return false;
}

/**
 * The page the widget runs on must be one of the workspace's allowed websites, so
 * nobody can put the widget on their own site. The helpdesk's own pages (the help
 * centre, the dashboard's widget demo) are always allowed. A browser always sends
 * Origin from another site; without one the call is from the helpdesk's own page (a
 * same-origin GET) or not from a browser at all, where the header would prove nothing.
 */
export function checkOrigin(origin: string | undefined, appOrigin: string, settings: StoredWidgetSettings): void {
  if (origin === undefined || origin === appOrigin) {
    return;
  }
  const hostname = hostnameOf(origin);
  if (!hostname || !isAllowedHost(hostname, settings.allowedDomains)) {
    throw new RequestError(403, "This website isn't allowed to show the chat. Add it under Settings → Widget → Allowed websites.");
  }
}

// ---------- The open widget ----------

/** Who is calling: the embed key, the page's Origin header, this install's own origin (always allowed), and the caller's IP address. */
export interface WidgetCaller {
  embedKey: string;
  origin: string | undefined;
  appOrigin: string;
  ip: string | undefined;
}

export interface OpenWidget {
  workspace: Workspace;
  settings: StoredWidgetSettings;
}

/** The widget with this embed key, turned on, called from one of its allowed websites. */
export async function findOpenWidget(db: Db, caller: WidgetCaller, now: Date): Promise<OpenWidget> {
  const { workspaceId, settings } = await findWidgetByEmbedKey(db, caller.embedKey, now);
  checkOrigin(caller.origin, caller.appOrigin, settings);
  if (!settings.enabled) {
    throw new RequestError(409, "This widget is turned off. Turn it on under Settings → Website widget.");
  }
  return { workspace: await getWorkspaceById(db, workspaceId), settings };
}

// ---------- Spam protection ----------

/** What a form sends to prove a person filled it in: Turnstile's token, and the address it came from. */
export interface HumanProof {
  turnstileToken: string | null;
  ip: string | undefined;
}

async function workspaceLanguage(db: Db, workspaceId: Id): Promise<string> {
  const row = await db.query.workspaces.findFirst({ columns: { defaultLanguage: true }, where: eq(workspaces.id, workspaceId) });
  return row?.defaultLanguage ?? "en";
}

/**
 * While the widget's spam protection is on (and the install has Turnstile's keys), a
 * contact form or a new chat needs a token Siteverify accepts. Otherwise it's refused
 * in the workspace's language, and the widget offers a fresh check. Returns true when
 * the token passed, false when spam protection is off and nothing was checked.
 */
export async function checkHuman(env: Env, db: Db, owner: WidgetOwner, proof: HumanProof): Promise<boolean> {
  if (formsTurnstileKey(env, owner.settings) === null) {
    return false;
  }
  if (await verifyTurnstile(env, proof.turnstileToken, proof.ip)) {
    return true;
  }
  const t = helpCentreTranslator(await workspaceLanguage(db, owner.workspaceId));
  throw new RequestError(403, t("widget:check.failed"));
}

// ---------- Chat sessions ----------

/** A chat's token works for a day; after that the widget starts a new chat. */
const SESSION_HOURS = 24;
const HOUR_MS = 60 * 60_000;

export interface ChatSession {
  workspaceId: Id;
  ticketId: Id;
}

export interface NewChatSession {
  token: string;
  statement: Statement;
}

/** A new token for the chat, and the statement that stores its hash, so it lands with the ticket. */
export async function createChatSession(db: Db, workspaceId: Id, ticketId: Id, now: Date): Promise<NewChatSession> {
  const token = randomToken();
  const statement = db.insert(widgetChatSessions).values({
    tokenHash: await hashToken(token),
    workspaceId,
    ticketId,
    createdAt: isoTime(now),
    expiresAt: isoTime(new Date(now.getTime() + SESSION_HOURS * HOUR_MS)),
  });
  return { token, statement };
}

/** The chat a token belongs to, or a 401 the widget answers by offering a new chat. */
export async function findChatSession(db: Db, token: string, now: Date): Promise<ChatSession> {
  const row = await db.query.widgetChatSessions.findFirst({
    columns: { workspaceId: true, ticketId: true },
    where: and(
      eq(widgetChatSessions.tokenHash, await hashToken(token)),
      gt(widgetChatSessions.expiresAt, isoTime(now)),
      inOpenWorkspace(widgetChatSessions.workspaceId),
    ),
  });
  if (!row) {
    throw new RequestError(401, "This chat has expired. Start a new one.");
  }
  return row;
}
