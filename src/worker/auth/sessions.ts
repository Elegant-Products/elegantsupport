import { and, eq, gt, isNull } from "drizzle-orm";
import type { Id } from "../../shared/types";
import type { Db } from "../db/client";
import { inOpenWorkspace } from "../db/open-workspaces";
import { agents, roles, sessions, users, workspaces } from "../db/schema";
import type { SignedInMember } from "../env";
import { newId } from "../lib/ids";
import { isoTime } from "../lib/time";
import { toRole, toWorkspace } from "../domain/workspace";
import { hashToken, randomToken } from "./tokens";

/** Sessions live in D1. The browser holds the token in a cookie (session-cookie.ts); D1 keeps only its hash. */

const SESSION_DAYS = 30;
const DAY_MS = 24 * 60 * 60_000;

export interface NewSession {
  token: string;
  expiresAt: Date;
}

/** A new session for the person, working in the workspace given, or in none (a cloud account with no workspace left). */
export async function createSession(db: Db, userId: Id, workspaceId: Id | null, now: Date): Promise<NewSession> {
  const token = randomToken();
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * DAY_MS);
  await db.insert(sessions).values({
    id: newId("ses"),
    tokenHash: await hashToken(token),
    userId,
    workspaceId,
    createdAt: isoTime(now),
    expiresAt: isoTime(expiresAt),
  });
  return { token, expiresAt };
}

export async function deleteSession(db: Db, token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, await hashToken(token)));
}

/** Moves a session to another of its person's workspaces. The caller checks they're an active member there. */
export async function moveSession(db: Db, token: string, workspaceId: Id): Promise<void> {
  await db
    .update(sessions)
    .set({ workspaceId })
    .where(eq(sessions.tokenHash, await hashToken(token)));
}

/**
 * Who a session token belongs to, or null when it's unknown or expired, or the agent
 * is no longer an active member of the session's workspace (moved to Trash, say).
 */
export async function findSignedInMember(db: Db, token: string, now: Date): Promise<SignedInMember | null> {
  const rows = await db
    .select({ agent: agents, user: users, workspace: workspaces, role: roles })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(workspaces, eq(workspaces.id, sessions.workspaceId))
    .innerJoin(agents, and(eq(agents.userId, sessions.userId), eq(agents.workspaceId, sessions.workspaceId)))
    .innerJoin(roles, and(eq(roles.workspaceId, agents.workspaceId), eq(roles.id, agents.roleId)))
    .where(
      and(
        eq(sessions.tokenHash, await hashToken(token)),
        gt(sessions.expiresAt, isoTime(now)),
        eq(agents.status, "active"),
        isNull(agents.trashedAt),
        inOpenWorkspace(sessions.workspaceId),
      ),
    )
    .limit(1);
  const row = rows[0];
  if (!row) {
    return null;
  }
  return {
    agent: { id: row.agent.id, userId: row.user.id, name: row.user.name, email: row.user.email },
    workspace: toWorkspace(row.workspace),
    role: toRole(row.role),
  };
}

/** Whose a session is, whether or not it has a workspace: null when the token is unknown or expired. */
export interface SessionAccount {
  userId: Id;
  workspaceId: Id | null;
}

/**
 * The account a session token belongs to, for the few routes a person with no workspace
 * may use (the cloud's Create workspace). Every other route uses findSignedInMember.
 */
export async function findSessionAccount(db: Db, token: string, now: Date): Promise<SessionAccount | null> {
  const session = await db
    .select({ userId: sessions.userId, workspaceId: sessions.workspaceId })
    .from(sessions)
    .where(and(eq(sessions.tokenHash, await hashToken(token)), gt(sessions.expiresAt, isoTime(now))))
    .get();
  if (!session) {
    return null;
  }
  return { userId: session.userId, workspaceId: session.workspaceId };
}
