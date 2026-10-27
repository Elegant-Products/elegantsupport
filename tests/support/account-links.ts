import { eq } from "drizzle-orm";
import { DEFAULT_AGENT_PREFERENCES } from "../../src/shared/agent-preferences";
import type { Id } from "../../src/shared/types";
import { hashToken, randomToken } from "../../src/worker/auth/tokens";
import { agents, emailChanges, invites, passwordResets, users } from "../../src/worker/db/schema";
import { newId } from "../../src/worker/lib/ids";
import { db } from "./world";

/**
 * Emailed links for tests, with tokens the test knows. The real ones only ever travel
 * by email, which tests can't read.
 */

const HOUR_MS = 60 * 60_000;

function hoursFromNow(hours: number): string {
  return new Date(Date.now() + hours * HOUR_MS).toISOString();
}

export interface InvitedPerson {
  token: string;
  agentId: Id;
  userId: Id;
  email: string;
}

interface InviteOptions {
  inviterAgentId: Id;
  /** An existing account (one with a password) is invited, instead of someone new. */
  existingUserId?: Id;
  expiresInHours?: number;
}

/** An invited agent and the link they were sent. */
export async function addInvite(workspaceId: Id, options: InviteOptions): Promise<InvitedPerson> {
  let userId = options.existingUserId;
  if (!userId) {
    userId = newId("us");
    await db
      .insert(users)
      .values({
        id: userId,
        email: `${userId}@example.com`,
        name: "invitee",
        jobTitle: "",
        avatarUrl: null,
        pendingEmail: null,
        passwordHash: null,
        createdAt: new Date().toISOString(),
      });
  }
  const agentId = newId("ag");
  await db.insert(agents).values({
    id: agentId,
    workspaceId,
    userId,
    roleId: "agent",
    status: "invited",
    availability: "away",
    signature: "",
    preferences: DEFAULT_AGENT_PREFERENCES,
    setupChecklistDismissed: false,
    createdAt: new Date().toISOString(),
    trashedAt: null,
  });
  const token = randomToken();
  await db.insert(invites).values({
    id: newId("inv"),
    tokenHash: await hashToken(token),
    workspaceId,
    agentId,
    inviterAgentId: options.inviterAgentId,
    createdAt: new Date().toISOString(),
    expiresAt: hoursFromNow(options.expiresInHours ?? 7 * 24),
    acceptedAt: null,
  });
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  return { token, agentId, userId, email: user.email };
}

export async function addResetLink(userId: Id, expiresInHours = 1): Promise<string> {
  const token = randomToken();
  await db.insert(passwordResets).values({
    id: newId("rst"),
    tokenHash: await hashToken(token),
    userId,
    createdAt: new Date().toISOString(),
    expiresAt: hoursFromNow(expiresInHours),
    usedAt: null,
  });
  return token;
}

export async function addEmailChange(userId: Id, newEmail: string, expiresInHours = 24): Promise<string> {
  const token = randomToken();
  await db.update(users).set({ pendingEmail: newEmail }).where(eq(users.id, userId));
  await db.insert(emailChanges).values({
    id: newId("ec"),
    tokenHash: await hashToken(token),
    userId,
    newEmail,
    createdAt: new Date().toISOString(),
    expiresAt: hoursFromNow(expiresInHours),
  });
  return token;
}
