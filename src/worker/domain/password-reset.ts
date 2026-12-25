import { and, eq, gt, isNull } from "drizzle-orm";
import { isStrongPassword, MIN_PASSWORD_LENGTH } from "../../shared/passwords";
import type { PasswordResetLink } from "../../shared/types";
import { deleteAppAccessStatements, revokeMcpGrants } from "../auth/app-access";
import { hashPassword } from "../auth/passwords";
import { clearSignInFailures } from "../auth/sign-in-limit";
import { hashToken } from "../auth/tokens";
import { runTogether, type Db } from "../db/client";
import { inOpenWorkspace } from "../db/open-workspaces";
import { agents, passwordResets, sessions, users } from "../db/schema";
import { sendAccountEmail } from "../hooks/email";
import { notFound, RequestError } from "../lib/errors";
import { newId } from "../lib/ids";
import { isoTime, minutesFrom } from "../lib/time";

/**
 * Resetting a forgotten password. The link carries a random token; only its hash is
 * stored. It works once, for an hour. Asking for one answers the same whether or not
 * the email has an account, so nobody can find out who has one.
 */

const LINK_MINUTES = 60;
/** One email a minute per account, so the form can't be used to flood someone's inbox. */
const MINUTES_BETWEEN_EMAILS = 1;

/** Accounts with a password. Someone invited who never joined has nothing to reset. */
async function findAccount(db: Db, email: string) {
  const user = await db.query.users.findFirst({ where: eq(users.email, email.trim().toLowerCase()) });
  if (!user || user.passwordHash === null) {
    return null;
  }
  return user;
}

async function emailedRecently(db: Db, userId: string, now: Date): Promise<boolean> {
  const since = isoTime(minutesFrom(now, -MINUTES_BETWEEN_EMAILS));
  const rows = await db
    .select({ tokenHash: passwordResets.tokenHash })
    .from(passwordResets)
    .where(and(eq(passwordResets.userId, userId), gt(passwordResets.createdAt, since)))
    .limit(1);
  return rows.length > 0;
}

/**
 * Emails a reset link when the address has an account; otherwise does nothing. The
 * route runs this after it has answered, so the time taken can't give the answer away.
 */
export async function requestPasswordReset(env: Env, db: Db, email: string, now: Date): Promise<void> {
  const user = await findAccount(db, email);
  if (!user || (await emailedRecently(db, user.id, now))) {
    return;
  }
  const workspaceId = await firstWorkspaceOf(db, user.id);
  if (!workspaceId) {
    return;
  }
  const resetId = newId("rst");
  await db.insert(passwordResets).values({
    id: resetId,
    tokenHash: null,
    userId: user.id,
    createdAt: isoTime(now),
    expiresAt: isoTime(minutesFrom(now, LINK_MINUTES)),
    usedAt: null,
  });
  await sendAccountEmail(env, { kind: "passwordReset", workspaceId, to: user.email, resetId });
}

/** An email goes out as a job, and every job belongs to a workspace: a reset email belongs to the account's first open one. */
async function firstWorkspaceOf(db: Db, userId: string): Promise<string | null> {
  const row = await db.query.agents.findFirst({
    where: and(eq(agents.userId, userId), inOpenWorkspace(agents.workspaceId)),
    orderBy: (agent, { asc }) => [asc(agent.createdAt)],
  });
  return row?.workspaceId ?? null;
}

async function findResetLink(db: Db, token: string) {
  const [row] = await db
    .select({ reset: passwordResets, email: users.email })
    .from(passwordResets)
    .innerJoin(users, eq(users.id, passwordResets.userId))
    .where(eq(passwordResets.tokenHash, await hashToken(token)));
  if (!row) {
    throw notFound("reset link");
  }
  return row;
}

function linkWorks(reset: typeof passwordResets.$inferSelect, now: Date): boolean {
  return reset.usedAt === null && reset.expiresAt > isoTime(now);
}

export async function getPasswordResetLink(db: Db, token: string, now: Date): Promise<PasswordResetLink> {
  const row = await findResetLink(db, token);
  if (!linkWorks(row.reset, now)) {
    return { status: "expired" };
  }
  return { status: "valid", email: row.email };
}

/**
 * Sets the new password, retires every reset link the account has, signs it out
 * everywhere, and turns off its API keys and connected apps (auth/app-access.ts):
 * whoever knew the old password has no way in left.
 */
export async function resetPassword(env: Env, db: Db, token: string, password: string, now: Date): Promise<void> {
  const row = await findResetLink(db, token);
  if (!linkWorks(row.reset, now)) {
    throw new RequestError(410, "This link has expired. Ask for a new one.");
  }
  if (!isStrongPassword(password)) {
    throw new RequestError(400, `Your password needs at least ${MIN_PASSWORD_LENGTH} characters, a letter and a number.`);
  }
  const userId = row.reset.userId;
  await runTogether(db, [
    db
      .update(users)
      .set({ passwordHash: await hashPassword(password) })
      .where(eq(users.id, userId)),
    db
      .update(passwordResets)
      .set({ usedAt: isoTime(now) })
      .where(and(eq(passwordResets.userId, userId), isNull(passwordResets.usedAt))),
    db.delete(sessions).where(eq(sessions.userId, userId)),
    ...deleteAppAccessStatements(db, userId),
  ]);
  await revokeMcpGrants(env, db, userId);
  await clearSignInFailures(db, row.email);
}
