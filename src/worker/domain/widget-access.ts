import { and, eq, gt, sql } from "drizzle-orm";
import type { Id, SatisfactionSettings, WidgetSettings } from "../../shared/types";
import { hashToken, randomToken } from "../auth/tokens";
import type { Db, Statement } from "../db/client";
import { widgetChatSessions, workspaceSettings } from "../db/schema";
import { RequestError } from "../lib/errors";
import { isoTime } from "../lib/time";

/**
 * Who may use the widget's public endpoints: the embed key finds the workspace,
 * the page's Origin must be one of its allowed websites, and a started chat is
 * reached only with its session token.
 */

// ---------- The widget's settings ----------

export interface WidgetOwner {
  workspaceId: Id;
  settings: WidgetSettings;
}

const WIDGET_NOT_FOUND = "This chat isn't available. Check the widget's install snippet.";

/** The workspace whose widget has this embed key. The widget settings are owned by the settings area; this only reads them. */
export async function findWidgetByEmbedKey(db: Db, embedKey: string): Promise<WidgetOwner> {
  const rows = await db
    .select({ workspaceId: workspaceSettings.workspaceId, value: workspaceSettings.value })
    .from(workspaceSettings)
    .where(and(eq(workspaceSettings.kind, "widget"), sql`json_extract(${workspaceSettings.value}, '$.embedKey') = ${embedKey}`))
    .limit(1);
  const row = rows[0];
  if (!row) {
    throw new RequestError(404, WIDGET_NOT_FOUND);
  }
  return { workspaceId: row.workspaceId, settings: row.value as WidgetSettings };
}

export async function findWidgetSettings(db: Db, workspaceId: Id): Promise<WidgetSettings> {
  const row = await db.query.workspaceSettings.findFirst({
    where: and(eq(workspaceSettings.workspaceId, workspaceId), eq(workspaceSettings.kind, "widget")),
  });
  if (!row) {
    throw new RequestError(404, WIDGET_NOT_FOUND);
  }
  return row.value as WidgetSettings;
}

/** Ratings are off until the workspace has saved its satisfaction settings. Owned by the automations area; this only reads them. */
export async function findSatisfactionSettings(db: Db, workspaceId: Id): Promise<SatisfactionSettings | null> {
  const row = await db.query.workspaceSettings.findFirst({
    where: and(eq(workspaceSettings.workspaceId, workspaceId), eq(workspaceSettings.kind, "satisfaction")),
  });
  if (!row) {
    return null;
  }
  return row.value as SatisfactionSettings;
}

// ---------- Allowed websites ----------

function hostnameOf(origin: string): string | null {
  try {
    return new URL(origin).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/** The site itself or its www. address: "lumenplugins.com" allows https://www.lumenplugins.com too. Other subdomains are listed on their own. */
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
export function checkOrigin(origin: string | undefined, appOrigin: string, settings: WidgetSettings): void {
  if (origin === undefined || origin === appOrigin) {
    return;
  }
  const hostname = hostnameOf(origin);
  if (!hostname || !isAllowedHost(hostname, settings.allowedDomains)) {
    throw new RequestError(403, "This website isn't allowed to show the chat. Add it under Settings → Widget → Allowed websites.");
  }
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
    where: and(eq(widgetChatSessions.tokenHash, await hashToken(token)), gt(widgetChatSessions.expiresAt, isoTime(now))),
  });
  if (!row) {
    throw new RequestError(401, "This chat has expired. Start a new one.");
  }
  return row;
}
