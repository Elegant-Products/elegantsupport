import { and, count, eq, gt } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { DEFAULT_AGENT_PREFERENCES } from "../../shared/agent-preferences";
import { isStrongPassword, MIN_PASSWORD_LENGTH } from "../../shared/passwords";
import { OWNER_ROLE_ID } from "../../shared/roles";
import type { AcceptInviteInput, Agent, Id, Invite, InviteStatus } from "../../shared/types";
import { hashPassword, verifyPassword } from "../auth/passwords";
import { countSignInTry, forgetSignInTry, SIGN_IN_WINDOW_MINUTES } from "../auth/sign-in-limit";
import { hashToken } from "../auth/tokens";
import { runTogether, type Db, type Statement } from "../db/client";
import { agents, invites, users, workspaces } from "../db/schema";
import type { SignedInMember } from "../env";
import { getOutboundEmailPolicy } from "../extensions";
import { sendAccountEmail } from "../hooks/email";
import { newId } from "../lib/ids";
import { notFound, RequestError } from "../lib/errors";
import { isoTime, minutesFrom } from "../lib/time";
import { getAgent } from "./agents";
import type { SignedIn } from "./auth";
import { checkCanGiveRole, findActiveRole } from "./workspace";

/**
 * Inviting teammates and the invite link. The invited agent row exists from the
 * moment of the invite (status "invited", so People → Staff shows them), with a
 * person (users) who has no password yet unless their email already has an account.
 * The link carries a random token; only its hash is stored. It works once, for 7 days.
 * A workspace sends at most MAX_INVITES_PER_DAY invites in any 24 hours, so the invite
 * form can't be used to send mail to a list of strangers.
 */

const INVITE_DAYS = 7;
const MINUTES_PER_DAY = 24 * 60;
const MAX_INVITES_PER_DAY = 20;

/** The part of an email before the @, as a new person's name until they choose one. */
function nameFromEmail(email: string): string {
  return email.split("@")[0];
}

/** The invited email may be new to this install, belong to someone with an account, or already be on this team. */
async function checkNotOnTeam(db: Db, workspaceId: Id, email: string, userId: Id | null): Promise<void> {
  if (userId === null) {
    return;
  }
  const existing = await db.query.agents.findFirst({ where: and(eq(agents.workspaceId, workspaceId), eq(agents.userId, userId)) });
  if (existing && existing.trashedAt !== null) {
    throw new RequestError(409, `${email} is in Trash. Restore them from Trash instead.`);
  }
  if (existing) {
    throw new RequestError(409, `${email} is already on your team.`);
  }
}

async function checkInviteLimit(db: Db, workspaceId: Id, now: Date): Promise<void> {
  const since = isoTime(minutesFrom(now, -MINUTES_PER_DAY));
  const [sent] = await db
    .select({ total: count() })
    .from(invites)
    .where(and(eq(invites.workspaceId, workspaceId), gt(invites.createdAt, since)));
  if (sent.total >= MAX_INVITES_PER_DAY) {
    throw new RequestError(429, `Your workspace has sent ${MAX_INVITES_PER_DAY} invites in the last 24 hours, the most it can. Invite more tomorrow.`);
  }
}

export interface NewInvite {
  email: string;
  roleId: Id;
}

/** Adds the person as invited and emails them the link. */
export async function inviteAgent(env: Env, db: Db, member: SignedInMember, input: NewInvite, now: Date): Promise<Agent> {
  const workspaceId = member.workspace.id;
  const email = input.email.trim().toLowerCase();
  if (input.roleId === OWNER_ROLE_ID) {
    throw new RequestError(409, "A workspace has one owner. Choose another role.");
  }
  await checkInviteLimit(db, workspaceId, now);
  const role = await findActiveRole(db, workspaceId, input.roleId);
  checkCanGiveRole(member, role);
  const existingUser = await db.query.users.findFirst({ where: eq(users.email, email) });
  await checkNotOnTeam(db, workspaceId, email, existingUser?.id ?? null);

  const statements: Statement[] = [];
  let userId: Id;
  if (existingUser) {
    userId = existingUser.id;
  } else {
    userId = newId("us");
    statements.push(
      db.insert(users).values({
        id: userId,
        email,
        name: nameFromEmail(email),
        jobTitle: "",
        avatarUrl: null,
        pendingEmail: null,
        passwordHash: null,
        createdAt: isoTime(now),
      }),
    );
  }
  const policy = getOutboundEmailPolicy();
  const refusal = await policy.refusal(env, db, workspaceId, now);
  if (refusal !== null) {
    throw new RequestError(429, refusal);
  }
  const agentId = newId("ag");
  statements.push(
    db.insert(agents).values({
      id: agentId,
      workspaceId,
      userId,
      roleId: role.id,
      status: "invited",
      availability: "away",
      signature: "",
      preferences: DEFAULT_AGENT_PREFERENCES,
      setupChecklistDismissed: false,
      createdAt: isoTime(now),
      trashedAt: null,
    }),
  );
  const inviteId = newId("inv");
  statements.push(
    db.insert(invites).values({
      id: inviteId,
      tokenHash: null,
      workspaceId,
      agentId,
      inviterAgentId: member.agent.id,
      createdAt: isoTime(now),
      expiresAt: isoTime(minutesFrom(now, INVITE_DAYS * MINUTES_PER_DAY)),
      acceptedAt: null,
    }),
  );
  await runTogether(db, statements);

  await sendAccountEmail(env, {
    kind: "invite",
    workspaceId,
    to: email,
    inviteId,
    inviterName: member.agent.name,
    workspaceName: member.workspace.name,
  });
  await policy.recordSent(db, workspaceId, now);
  return getAgent(db, workspaceId, agentId, now);
}

// ---------- The invite link ----------

const inviter = alias(users, "inviter");
const inviterAgent = alias(agents, "inviter_agent");

async function findInvite(db: Db, token: string) {
  const [row] = await db
    .select({ invite: invites, agent: agents, user: users, workspace: workspaces, inviterName: inviter.name })
    .from(invites)
    .innerJoin(agents, eq(agents.id, invites.agentId))
    .innerJoin(users, eq(users.id, agents.userId))
    .innerJoin(workspaces, eq(workspaces.id, invites.workspaceId))
    .leftJoin(inviterAgent, eq(inviterAgent.id, invites.inviterAgentId))
    .leftJoin(inviter, eq(inviter.id, inviterAgent.userId))
    .where(eq(invites.tokenHash, await hashToken(token)));
  if (!row) {
    throw notFound("invite");
  }
  return row;
}

type InviteRow = Awaited<ReturnType<typeof findInvite>>;

/** A pending invite stops working when it runs out, its teammate is moved to Trash or its workspace is closed. */
function statusOf(row: InviteRow, now: Date): InviteStatus {
  if (row.invite.acceptedAt !== null) {
    return "accepted";
  }
  if (row.invite.expiresAt <= isoTime(now) || row.agent.trashedAt !== null || row.workspace.closedAt !== null) {
    return "expired";
  }
  return "pending";
}

export async function getInvite(db: Db, token: string, now: Date): Promise<Invite> {
  const row = await findInvite(db, token);
  return {
    workspaceName: row.workspace.name,
    // The person who sent it may have been deleted since; then the workspace invited them.
    inviterName: row.inviterName ?? row.workspace.name,
    email: row.user.email,
    status: statusOf(row, now),
    hasAccount: row.user.passwordHash !== null,
  };
}

function checkInviteIsPending(row: InviteRow, now: Date): void {
  const status = statusOf(row, now);
  if (status === "expired") {
    throw new RequestError(410, "This invite has expired. Ask for a new one.");
  }
  if (status === "accepted") {
    throw new RequestError(409, "This invite was accepted already. Sign in instead.");
  }
}

/** A new person names themselves and sets a password that meets the rules. */
async function newAccountDetails(row: InviteRow, name: string, password: string): Promise<{ name: string; passwordHash: string }> {
  if (row.user.passwordHash !== null) {
    throw new RequestError(409, "This email already has an account. Sign in with its password to join.");
  }
  const trimmedName = name.trim();
  if (trimmedName === "") {
    throw new RequestError(400, "Enter your name.");
  }
  if (!isStrongPassword(password)) {
    throw new RequestError(400, `Your password needs at least ${MIN_PASSWORD_LENGTH} characters, a letter and a number.`);
  }
  return { name: trimmedName, passwordHash: await hashPassword(password) };
}

/**
 * Someone with an account proves it with their password. Wrong guesses count toward
 * the sign-in limit. A 403, not a 401: the dashboard takes a 401 to mean "signed out".
 */
async function checkExistingAccount(db: Db, row: InviteRow, password: string, ipAddress: string | null, now: Date): Promise<void> {
  const storedHash = row.user.passwordHash;
  if (storedHash === null) {
    throw new RequestError(409, "This email doesn't have an account yet. Create one to join.");
  }
  const tryId = await countSignInTry(db, row.user.email, ipAddress, now);
  if (tryId === null) {
    throw new RequestError(429, `Too many sign-in attempts. Wait ${SIGN_IN_WINDOW_MINUTES} minutes and try again, or reset your password.`);
  }
  if (!(await verifyPassword(password, storedHash))) {
    throw new RequestError(403, "That password doesn't match this account. Check it and try again.");
  }
  await forgetSignInTry(db, tryId);
}

/** Joins the workspace. The route then signs the person in to it. */
export async function acceptInvite(db: Db, token: string, input: AcceptInviteInput, ipAddress: string | null, now: Date): Promise<SignedIn> {
  const row = await findInvite(db, token);
  checkInviteIsPending(row, now);
  const statements: Statement[] = [];
  if (input.kind === "newAccount") {
    const details = await newAccountDetails(row, input.name, input.password);
    statements.push(db.update(users).set(details).where(eq(users.id, row.user.id)));
  } else {
    await checkExistingAccount(db, row, input.password, ipAddress, now);
  }
  statements.push(db.update(agents).set({ status: "active" }).where(eq(agents.id, row.agent.id)));
  statements.push(
    db
      .update(invites)
      .set({ acceptedAt: isoTime(now) })
      .where(eq(invites.id, row.invite.id)),
  );
  await runTogether(db, statements);
  return { userId: row.user.id, agentId: row.agent.id, workspaceId: row.workspace.id };
}
