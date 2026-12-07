import { and, eq, ne } from "drizzle-orm";
import { isStrongPassword } from "../../shared/passwords";
import type { EmailChangeLink, Profile, ProfilePatch } from "../../shared/types";
import { deleteAppAccessStatements, revokeMcpGrants } from "../auth/app-access";
import { hashPassword, verifyPassword } from "../auth/passwords";
import { countSignInTry, forgetSignInTry, SIGN_IN_WINDOW_MINUTES } from "../auth/sign-in-limit";
import { hashToken } from "../auth/tokens";
import { runTogether, type Db, type Statement } from "../db/client";
import { agents, emailChanges, sessions, users } from "../db/schema";
import type { SignedInMember } from "../env";
import { sendAccountEmail, sendSystemEmail } from "../hooks/email";
import { notFound, RequestError } from "../lib/errors";
import { newId } from "../lib/ids";
import { isoTime, minutesFrom } from "../lib/time";
import { emailChangeRequestedNotice } from "./account-emails";

/**
 * The signed-in agent's own details. The name, email, photo and job title belong to
 * the person (users), so every workspace they're in shows the same ones; the
 * signature belongs to their place in this workspace (agents).
 *
 * A new email address waits in users.pending_email until the link sent to it is
 * opened (email_changes keeps the link's hash). It works once, for 24 hours.
 */

const EMAIL_LINK_MINUTES = 24 * 60;

export async function getProfile(db: Db, member: SignedInMember): Promise<Profile> {
  const [row] = await db
    .select({ user: users, signature: agents.signature })
    .from(agents)
    .innerJoin(users, eq(users.id, agents.userId))
    .where(eq(agents.id, member.agent.id));
  return {
    name: row.user.name,
    email: row.user.email,
    pendingEmail: row.user.pendingEmail,
    jobTitle: row.user.jobTitle,
    avatarUrl: row.user.avatarUrl,
    signature: row.signature,
  };
}

/** The person's own fields from the patch: name, job title and photo. */
function userChanges(patch: ProfilePatch): Partial<typeof users.$inferInsert> {
  const changes: Partial<typeof users.$inferInsert> = {};
  if (patch.name !== undefined) {
    const name = patch.name.trim();
    if (name === "") {
      throw new RequestError(400, "Enter your name.");
    }
    changes.name = name;
  }
  if (patch.jobTitle !== undefined) {
    changes.jobTitle = patch.jobTitle.trim();
  }
  if (patch.avatarUrl !== undefined) {
    changes.avatarUrl = patch.avatarUrl;
  }
  return changes;
}

export async function updateProfile(db: Db, member: SignedInMember, patch: ProfilePatch): Promise<Profile> {
  const statements: Statement[] = [];
  const changes = userChanges(patch);
  if (Object.keys(changes).length > 0) {
    statements.push(db.update(users).set(changes).where(eq(users.id, member.agent.userId)));
  }
  if (patch.signature !== undefined) {
    statements.push(db.update(agents).set({ signature: patch.signature.trim() }).where(eq(agents.id, member.agent.id)));
  }
  await runTogether(db, statements);
  return getProfile(db, member);
}

// ---------- Changing the email address ----------

/** Another person has this address, here or in another workspace on this install. */
async function isTaken(db: Db, email: string, ownUserId: string): Promise<boolean> {
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, email), ne(users.id, ownUserId)))
    .limit(1);
  return rows.length > 0;
}

async function checkAddressIsFree(db: Db, email: string, ownUserId: string): Promise<void> {
  if (await isTaken(db, email, ownUserId)) {
    throw new RequestError(409, "Someone already uses that address. Choose another one.");
  }
}

/** Replaces any earlier link with a new one for `newEmail` and emails it there. */
async function sendConfirmationLink(env: Env, db: Db, member: SignedInMember, newEmail: string, now: Date): Promise<void> {
  const userId = member.agent.userId;
  const changeId = newId("ec");
  await runTogether(db, [
    db.update(users).set({ pendingEmail: newEmail }).where(eq(users.id, userId)),
    db.delete(emailChanges).where(eq(emailChanges.userId, userId)),
    db.insert(emailChanges).values({
      id: changeId,
      tokenHash: null,
      userId,
      newEmail,
      createdAt: isoTime(now),
      expiresAt: isoTime(minutesFrom(now, EMAIL_LINK_MINUTES)),
    }),
  ]);
  await sendAccountEmail(env, { kind: "emailChange", workspaceId: member.workspace.id, to: newEmail, changeId, currentEmail: member.agent.email });
}

export interface EmailChangeRequest {
  newEmail: string;
  currentPassword: string;
}

/**
 * The route has checked the new address looks like an email address. The current
 * password is checked like a password change's (checkCurrentPassword), since the new
 * address leads to the whole account. The current address hears that a change was asked
 * for, so a change nobody there asked for doesn't go unnoticed.
 */
export async function requestEmailChange(
  env: Env,
  db: Db,
  member: SignedInMember,
  input: EmailChangeRequest,
  ipAddress: string | null,
  now: Date,
): Promise<Profile> {
  await checkCurrentPassword(db, member, input.currentPassword, ipAddress, now);
  const email = input.newEmail.trim().toLowerCase();
  if (email === member.agent.email) {
    throw new RequestError(409, "That's already your email.");
  }
  await checkAddressIsFree(db, email, member.agent.userId);
  await sendConfirmationLink(env, db, member, email, now);
  await sendSystemEmail(env, emailChangeRequestedNotice(member.workspace.id, member.agent.email, email));
  return getProfile(db, member);
}

/** Sends a fresh link for the waiting change; the earlier one stops working. */
export async function resendEmailChange(env: Env, db: Db, member: SignedInMember, now: Date): Promise<Profile> {
  const profile = await getProfile(db, member);
  if (profile.pendingEmail === null) {
    throw new RequestError(409, "There's no email change waiting. Start it again from your profile.");
  }
  await sendConfirmationLink(env, db, member, profile.pendingEmail, now);
  return getProfile(db, member);
}

export async function cancelEmailChange(db: Db, member: SignedInMember): Promise<Profile> {
  const userId = member.agent.userId;
  await runTogether(db, [
    db.update(users).set({ pendingEmail: null }).where(eq(users.id, userId)),
    db.delete(emailChanges).where(eq(emailChanges.userId, userId)),
  ]);
  return getProfile(db, member);
}

async function findEmailChange(db: Db, token: string) {
  const row = await db.query.emailChanges.findFirst({ where: eq(emailChanges.tokenHash, await hashToken(token)) });
  if (!row) {
    throw notFound("link");
  }
  return row;
}

/** Opened signed out, from the new address's inbox. */
export async function getEmailChangeLink(db: Db, token: string, now: Date): Promise<EmailChangeLink> {
  const change = await findEmailChange(db, token);
  if (change.expiresAt <= isoTime(now)) {
    return { status: "expired" };
  }
  return { status: "valid", newEmail: change.newEmail };
}

/** The new address becomes the account's email, so it's the one to sign in with from now on. */
export async function confirmEmailChange(db: Db, token: string, now: Date): Promise<void> {
  const change = await findEmailChange(db, token);
  if (change.expiresAt <= isoTime(now)) {
    throw new RequestError(410, "This link has expired. Change your email again from your profile to get a new one.");
  }
  // Someone else may have taken the address while the link waited.
  await checkAddressIsFree(db, change.newEmail, change.userId);
  await runTogether(db, [
    db.update(users).set({ email: change.newEmail, pendingEmail: null }).where(eq(users.id, change.userId)),
    db.delete(emailChanges).where(eq(emailChanges.userId, change.userId)),
  ]);
}

// ---------- Changing the password ----------

export interface PasswordChange {
  currentPassword: string;
  newPassword: string;
}

/** The signed-in person's password, before a change to their sign-in. Wrong guesses count toward the sign-in limit. */
async function checkCurrentPassword(db: Db, member: SignedInMember, password: string, ipAddress: string | null, now: Date): Promise<void> {
  const tryId = await countSignInTry(db, member.agent.email, ipAddress, now);
  if (tryId === null) {
    throw new RequestError(429, `Too many wrong passwords. Wait ${SIGN_IN_WINDOW_MINUTES} minutes and try again.`);
  }
  const [user] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, member.agent.userId));
  const matches = user.passwordHash !== null && (await verifyPassword(password, user.passwordHash));
  if (!matches) {
    throw new RequestError(403, "That isn't your current password. Check it and try again.");
  }
  await forgetSignInTry(db, tryId);
}

/**
 * The current password first (checkCurrentPassword). Other browsers signed in to the
 * account are signed out; this one (`sessionToken`) stays. The person's API keys and
 * connected apps are turned off, as on a reset.
 */
export async function changePassword(
  env: Env,
  db: Db,
  member: SignedInMember,
  input: PasswordChange,
  sessionToken: string,
  ipAddress: string | null,
  now: Date,
): Promise<void> {
  await checkCurrentPassword(db, member, input.currentPassword, ipAddress, now);
  if (!isStrongPassword(input.newPassword)) {
    throw new RequestError(400, "Your new password doesn't meet the rules listed under it.");
  }
  if (input.newPassword === input.currentPassword) {
    throw new RequestError(400, "Your new password is the same as your current one. Choose a different one.");
  }
  await runTogether(db, [
    db
      .update(users)
      .set({ passwordHash: await hashPassword(input.newPassword) })
      .where(eq(users.id, member.agent.userId)),
    db.delete(sessions).where(and(eq(sessions.userId, member.agent.userId), ne(sessions.tokenHash, await hashToken(sessionToken)))),
    ...deleteAppAccessStatements(db, member.agent.userId),
  ]);
  await revokeMcpGrants(env, db, member.agent.userId);
}
