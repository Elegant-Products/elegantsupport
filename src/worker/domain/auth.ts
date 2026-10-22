import { asc, eq } from "drizzle-orm";
import type { Id } from "../../shared/types";
import type { Db } from "../db/client";
import { agents, users } from "../db/schema";
import { RequestError } from "../lib/errors";
import { hashPassword, verifyPassword } from "../auth/passwords";
import { clearSignInFailures, recordSignInFailure, SIGN_IN_WINDOW_MINUTES, signInLimitReached } from "../auth/sign-in-limit";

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

const WRONG_PASSWORD = "That email and password don't match. Check them and try again.";

async function passwordMatches(password: string, storedHash: string | null): Promise<boolean> {
  if (storedHash === null) {
    // Same work as a real check, so the time taken doesn't reveal whether the email has an account.
    await hashPassword(password);
    return false;
  }
  return verifyPassword(password, storedHash);
}

/** Self-hosted installs have one workspace. In the cloud the oldest membership opens first; the switcher moves between them. */
async function chooseMembership(db: Db, userId: Id): Promise<{ agentId: Id; workspaceId: Id }> {
  const memberships = await db.select().from(agents).where(eq(agents.userId, userId)).orderBy(asc(agents.createdAt));
  for (const membership of memberships) {
    if (membership.status === "active" && membership.trashedAt === null) {
      return { agentId: membership.id, workspaceId: membership.workspaceId };
    }
  }
  const removed = memberships.some((membership) => membership.trashedAt !== null);
  if (removed) {
    throw new RequestError(403, "This account was removed from the workspace. Ask an admin to restore it from Trash.");
  }
  throw new RequestError(403, "This account isn't part of a workspace. Ask an admin to invite you.");
}

export async function signIn(db: Db, input: SignInInput, now: Date): Promise<SignedIn> {
  const email = input.email.trim().toLowerCase();
  if (await signInLimitReached(db, email, input.ipAddress, now)) {
    throw new RequestError(429, `Too many sign-in attempts. Wait ${SIGN_IN_WINDOW_MINUTES} minutes and try again, or reset your password.`);
  }
  const user = await db.query.users.findFirst({ where: eq(users.email, email) });
  const matches = await passwordMatches(input.password, user?.passwordHash ?? null);
  if (!user || !matches) {
    await recordSignInFailure(db, email, input.ipAddress, now);
    throw new RequestError(401, WRONG_PASSWORD);
  }
  await clearSignInFailures(db, email);
  const membership = await chooseMembership(db, user.id);
  return { userId: user.id, agentId: membership.agentId, workspaceId: membership.workspaceId };
}
