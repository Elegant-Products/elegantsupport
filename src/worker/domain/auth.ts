import { and, asc, eq } from "drizzle-orm";
import type { Id } from "../../shared/types";
import type { Db } from "../db/client";
import { inOpenWorkspace } from "../db/open-workspaces";
import { agents, users } from "../db/schema";
import { RequestError } from "../lib/errors";
import { hashPassword, verifyPassword } from "../auth/passwords";
import { clearSignInFailures, countSignInTry, SIGN_IN_WINDOW_MINUTES } from "../auth/sign-in-limit";
import { areAccountsWithoutWorkspaceAllowed } from "../extensions";

/** Signing in with an email and password. The route turns the result into a session cookie. */

export interface SignInInput {
  email: string;
  password: string;
  ipAddress: string | null;
}

/** Who signed in, and the workspace their session opens in. */
export interface SignedIn {
  userId: Id;
  agentId: Id;
  workspaceId: Id;
}

/** A workspace someone can work in: their agent there, and the workspace. */
interface Membership {
  agentId: Id;
  workspaceId: Id;
}

/**
 * Who signed in with their password, and the workspace their session opens in. The
 * membership is null only where accounts without a workspace are allowed (the cloud):
 * that session may only create a workspace.
 */
export interface PasswordSignIn {
  userId: Id;
  membership: Membership | null;
}

const WRONG_PASSWORD = "That email and password don't match. Check them and try again.";

async function passwordMatches(password: string, storedHash: string | null): Promise<boolean> {
  if (storedHash === null) {
    // Same work as a real check, so the time taken doesn't reveal whether the email has an account.
    await hashPassword(password);
    return false;
  }
  return verifyPassword(password, storedHash);
}

/**
 * Self-hosted installs have one workspace. In the cloud the oldest membership opens first;
 * the switcher moves between them. With none left, the cloud still signs the person in
 * (null), so they can create a workspace; a self-hosted install refuses.
 */
async function chooseMembership(db: Db, userId: Id): Promise<Membership | null> {
  const memberships = await db
    .select()
    .from(agents)
    .where(and(eq(agents.userId, userId), inOpenWorkspace(agents.workspaceId)))
    .orderBy(asc(agents.createdAt));
  for (const membership of memberships) {
    if (membership.status === "active" && membership.trashedAt === null) {
      return { agentId: membership.id, workspaceId: membership.workspaceId };
    }
  }
  if (areAccountsWithoutWorkspaceAllowed()) {
    return null;
  }
  const removed = memberships.some((membership) => membership.trashedAt !== null);
  if (removed) {
    throw new RequestError(403, "This account was removed from the workspace. Ask an admin to restore it from Trash.");
  }
  throw new RequestError(403, "This account isn't part of a workspace. Ask an admin to invite you.");
}

export async function signIn(db: Db, input: SignInInput, now: Date): Promise<PasswordSignIn> {
  const email = input.email.trim().toLowerCase();
  const tryId = await countSignInTry(db, email, input.ipAddress, now);
  if (tryId === null) {
    throw new RequestError(429, `Too many sign-in attempts. Wait ${SIGN_IN_WINDOW_MINUTES} minutes and try again, or reset your password.`);
  }
  const user = await db.query.users.findFirst({ where: eq(users.email, email) });
  const matches = await passwordMatches(input.password, user?.passwordHash ?? null);
  if (!user || !matches) {
    throw new RequestError(401, WRONG_PASSWORD);
  }
  await clearSignInFailures(db, email);
  const membership = await chooseMembership(db, user.id);
  return { userId: user.id, membership };
}
