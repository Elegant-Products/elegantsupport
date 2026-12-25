import { and, eq, gt } from "drizzle-orm";
import type { Id, WidgetVisitorCodeRequest, WidgetVisitorCodeSent } from "../../shared/types";
import { hashToken, randomToken } from "../auth/tokens";
import type { Db } from "../db/client";
import { inOpenWorkspace } from "../db/open-workspaces";
import { mailboxes, widgetVisitors, workspaces } from "../db/schema";
import { formatAddress } from "../email/addresses";
import { sendFromMailbox } from "../email/mailbox-sender";
import { deliverSystemEmail } from "../hooks/email";
import { RequestError } from "../lib/errors";
import { newId } from "../lib/ids";
import { isoTime } from "../lib/time";
import { firstMailbox } from "./customer-conversations";
import { visitorCodeEmail } from "./visitor-code-email";
import { checkHuman, findOpenWidget, type WidgetCaller } from "./widget-access";

/**
 * A website widget's returning visitor. The widget keeps the visitor's token in the
 * browser, so the conversations started from that browser are theirs on every visit.
 * To see every conversation of an email address, from any channel or device, the
 * visitor types the code emailed to it: until then an address typed into a form proves
 * nothing, so it never opens anyone else's conversations.
 */

const DAY_MS = 24 * 60 * 60_000;
const MINUTE_MS = 60_000;
/** A visitor who doesn't come back for a year is forgotten (domain/pruning.ts). */
const VISITOR_DAYS = 365;
const CODE_MINUTES = 10;
const MAX_CODE_ATTEMPTS = 5;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface WidgetVisitor {
  id: Id;
  workspaceId: Id;
  /** The address the visitor confirmed with a code; null until they do. */
  verifiedEmail: string | null;
}

function expiryFrom(now: Date): string {
  return isoTime(new Date(now.getTime() + VISITOR_DAYS * DAY_MS));
}

async function visitorRow(db: Db, token: string, now: Date) {
  return db.query.widgetVisitors.findFirst({
    where: and(eq(widgetVisitors.tokenHash, await hashToken(token)), gt(widgetVisitors.expiresAt, isoTime(now)), inOpenWorkspace(widgetVisitors.workspaceId)),
  });
}

/** Coming back moves the year ahead, written at most once a day. */
async function markSeen(db: Db, row: typeof widgetVisitors.$inferSelect, now: Date): Promise<void> {
  const seenToday = now.getTime() - new Date(row.lastSeenAt).getTime() < DAY_MS;
  if (seenToday) {
    return;
  }
  await db
    .update(widgetVisitors)
    .set({ lastSeenAt: isoTime(now), expiresAt: expiryFrom(now) })
    .where(eq(widgetVisitors.id, row.id));
}

/** The visitor a token belongs to, or a 401 the widget answers by forgetting the token. */
export async function findVisitor(db: Db, token: string, now: Date): Promise<WidgetVisitor> {
  const row = await visitorRow(db, token, now);
  if (!row) {
    throw new RequestError(401, "Confirm your email again to see your conversations.");
  }
  await markSeen(db, row, now);
  return { id: row.id, workspaceId: row.workspaceId, verifiedEmail: row.verifiedEmail };
}

export interface BrowserVisitor {
  visitor: WidgetVisitor;
  token: string;
}

async function createVisitor(db: Db, workspaceId: Id, now: Date): Promise<BrowserVisitor> {
  const token = randomToken();
  const id = newId("wv");
  await db.insert(widgetVisitors).values({
    id,
    workspaceId,
    tokenHash: await hashToken(token),
    verifiedEmail: null,
    pendingEmail: null,
    codeHash: null,
    codeExpiresAt: null,
    codeAttempts: 0,
    createdAt: isoTime(now),
    lastSeenAt: isoTime(now),
    expiresAt: expiryFrom(now),
  });
  return { visitor: { id, workspaceId, verifiedEmail: null }, token };
}

/** The visitor this browser already is in this workspace, or a new one when its token is missing, expired or another workspace's. */
export async function visitorForBrowser(db: Db, workspaceId: Id, token: string | null, now: Date): Promise<BrowserVisitor> {
  if (token) {
    const row = await visitorRow(db, token, now);
    if (row && row.workspaceId === workspaceId) {
      await markSeen(db, row, now);
      return { visitor: { id: row.id, workspaceId, verifiedEmail: row.verifiedEmail }, token };
    }
  }
  return createVisitor(db, workspaceId, now);
}

/** Signing out on a shared computer: the token stops working, and this browser's conversations are no longer anyone's. */
export async function forgetVisitor(db: Db, visitor: WidgetVisitor): Promise<void> {
  await db.delete(widgetVisitors).where(eq(widgetVisitors.id, visitor.id));
}

// ---------- The emailed code ----------

function checkEmail(email: string): string {
  const trimmed = email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(trimmed)) {
    throw new RequestError(400, "Enter an email address like name@example.com.");
  }
  return trimmed;
}

/** Six digits, from the platform's secure random numbers. */
function newCode(): string {
  const [random] = crypto.getRandomValues(new Uint32Array(1));
  return String(random % 1_000_000).padStart(6, "0");
}

/**
 * Emails a sign-in code to the address and keeps its hash on the visitor, with this
 * browser's visitor kept (or added), so their conversations stay theirs. A new code
 * replaces the last one. With spam protection on, the request needs Turnstile's token,
 * so nobody can use the widget to send mail to strangers in bulk.
 */
export async function sendVisitorCode(env: Env, db: Db, input: WidgetVisitorCodeRequest, caller: WidgetCaller, now: Date): Promise<WidgetVisitorCodeSent> {
  const { workspace, settings } = await findOpenWidget(db, caller, now);
  const email = checkEmail(input.email);
  await checkHuman(env, db, { workspaceId: workspace.id, settings }, { turnstileToken: input.turnstileToken, ip: caller.ip });

  const { visitor, token } = await visitorForBrowser(db, workspace.id, input.visitorToken, now);
  const code = newCode();
  await db
    .update(widgetVisitors)
    .set({
      pendingEmail: email,
      codeHash: await hashToken(code),
      codeExpiresAt: isoTime(new Date(now.getTime() + CODE_MINUTES * MINUTE_MS)),
      codeAttempts: 0,
    })
    .where(eq(widgetVisitors.id, visitor.id));
  await emailCode(env, db, workspace.id, email, code, now);
  return { visitorToken: token };
}

/** From the workspace's first mailbox, like its other email to customers; from the install's own address when it has none. */
async function emailCode(env: Env, db: Db, workspaceId: Id, to: string, code: string, now: Date): Promise<void> {
  const workspace = await db.query.workspaces.findFirst({ columns: { name: true }, where: eq(workspaces.id, workspaceId) });
  const workspaceName = workspace?.name ?? "";
  const email = visitorCodeEmail({ workspaceName, code, minutes: CODE_MINUTES });

  const mailboxId = await firstMailbox(db, workspaceId).catch(() => null);
  const mailbox = mailboxId
    ? await db.query.mailboxes.findFirst({ where: and(eq(mailboxes.workspaceId, workspaceId), eq(mailboxes.id, mailboxId)) })
    : undefined;
  if (!mailbox) {
    await deliverSystemEmail(env, db, { workspaceId, to, ...email });
    return;
  }
  await sendFromMailbox(
    env,
    db,
    mailbox,
    workspaceName,
    {
      workspaceId,
      to,
      replyTo: formatAddress(workspaceName, mailbox.forwardingAddress),
      subject: email.subject,
      text: email.text,
      html: email.html,
      headers: {},
      attachments: [],
    },
    now,
  );
}

/** The code from the email confirms the address: from now on the visitor sees every conversation of it. Returns the visitor, confirmed. */
export async function verifyVisitorCode(db: Db, visitor: WidgetVisitor, code: string, now: Date): Promise<WidgetVisitor> {
  const row = await db.query.widgetVisitors.findFirst({ where: eq(widgetVisitors.id, visitor.id) });
  const hasLiveCode = row && row.codeHash && row.pendingEmail && row.codeExpiresAt && row.codeExpiresAt > isoTime(now);
  if (!row || !hasLiveCode) {
    throw new RequestError(400, "That code has expired. Ask for a new one.");
  }
  if ((await hashToken(code.trim())) !== row.codeHash) {
    return countWrongCode(db, row.id, row.codeAttempts + 1);
  }
  await db
    .update(widgetVisitors)
    .set({ verifiedEmail: row.pendingEmail, pendingEmail: null, codeHash: null, codeExpiresAt: null, codeAttempts: 0 })
    .where(eq(widgetVisitors.id, row.id));
  return { ...visitor, verifiedEmail: row.pendingEmail };
}

/** A wrong code counts; after a few the code stops working, so it can't be guessed. Always throws. */
async function countWrongCode(db: Db, visitorId: Id, attempts: number): Promise<never> {
  if (attempts >= MAX_CODE_ATTEMPTS) {
    await db.update(widgetVisitors).set({ codeHash: null, codeExpiresAt: null, codeAttempts: 0 }).where(eq(widgetVisitors.id, visitorId));
    throw new RequestError(400, "That's too many tries. Ask for a new code.");
  }
  await db.update(widgetVisitors).set({ codeAttempts: attempts }).where(eq(widgetVisitors.id, visitorId));
  throw new RequestError(400, "That code isn't right. Check the email and try again.");
}
