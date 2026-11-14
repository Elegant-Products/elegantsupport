import type { Agent, Invite, PasswordResetLink } from "../../../shared/types";
import { isStrongPassword, MIN_PASSWORD_LENGTH } from "../../../shared/passwords";
import type { AcceptInviteInput } from "../../../shared/types";
import { ApiError } from "../client";
import * as data from "./fixtures";
import { readStartingIdentity } from "./starting-identity";
import { turnOffAppAccessOf } from "./profile";
import { notFound, store } from "./store";

/**
 * Password reset links and invites in the mock. Real links carry a long
 * random token; the demo ones have readable tokens so /dev/account can link
 * to each state:
 * - /reset-password/rst_demo works once, for whoever asked for a link last (Asad at first).
 * - /reset-password/rst_expired has expired.
 * - /invite/inv_jonas is Jonas's invite: he creates his account.
 * - /invite/inv_priya is Priya's: her email already has an account, so she signs in.
 * - /invite/inv_expired has expired, and /invite/inv_used was accepted already.
 */

interface MockResetLink {
  email: string;
  expired: boolean;
}

interface MockInvite {
  /** The invited teammate, who shows as Invited on People → Staff until they accept. */
  agentId: string | null;
  email: string;
  inviterId: string;
  status: Invite["status"];
}

const DEMO_RESET_TOKEN = "rst_demo";

const resetLinks = new Map<string, MockResetLink>([
  [DEMO_RESET_TOKEN, { email: readStartingIdentity().agentEmail, expired: false }],
  ["rst_expired", { email: "daniel@elegantproducts.ai", expired: true }],
]);

/** Someone who has an Elegant Support account already, invited to Elegant Products as well. */
const priya: Agent = {
  id: "ag_priya",
  name: "Priya Shah",
  email: "priya@brightforms.io",
  roleId: "agent",
  status: "invited",
  availability: "away",
  avatarUrl: null,
  jobTitle: "",
  teamIds: [],
  stats: { avgFirstResponseMinutes: null, chatsHandled: 0 },
  trashedAt: null,
};

/** Emails with an account on this server outside this workspace. */
const emailsWithAccounts = new Set([priya.email]);

const invites = new Map<string, MockInvite>([
  ["inv_jonas", { agentId: "ag_jonas", email: "jonas@elegantproducts.ai", inviterId: data.currentAgentId, status: "pending" }],
  ["inv_priya", { agentId: priya.id, email: priya.email, inviterId: data.currentAgentId, status: "pending" }],
  ["inv_expired", { agentId: null, email: "ana@elegantproducts.ai", inviterId: data.currentAgentId, status: "expired" }],
  ["inv_used", { agentId: "ag_leo", email: "leo@elegantproducts.ai", inviterId: data.currentAgentId, status: "accepted" }],
]);

/** Adds Priya to the team as invited. Runs when the mock starts. */
export function addDemoInvitees(): void {
  // A hot reload in development runs this again; she is already there.
  const alreadyAdded = store.agents.some((agent) => agent.id === priya.id);
  if (alreadyAdded) {
    return;
  }
  store.agents = [...store.agents, structuredClone(priya)];
}

/** An active teammate here, or someone with an account outside this workspace. */
function hasAccount(email: string): boolean {
  if (emailsWithAccounts.has(email)) {
    return true;
  }
  return store.agents.some((agent) => agent.email.toLowerCase() === email && agent.status === "active" && agent.trashedAt === null);
}

export function requestPasswordReset(email: string): void {
  const wanted = email.trim().toLowerCase();
  // The demo link goes to whoever asked last, so it can be tried with any account's email.
  if (hasAccount(wanted)) {
    resetLinks.set(DEMO_RESET_TOKEN, { email: wanted, expired: false });
  }
}

function findResetLink(token: string): MockResetLink {
  return resetLinks.get(token) ?? notFound("reset link");
}

export function getPasswordResetLink(token: string): PasswordResetLink {
  const link = findResetLink(token);
  if (link.expired) {
    return { status: "expired" };
  }
  return { status: "valid", email: link.email };
}

function checkNewPassword(password: string): void {
  if (!isStrongPassword(password)) {
    throw new ApiError(`Your password needs at least ${MIN_PASSWORD_LENGTH} characters, a letter and a number.`, 400);
  }
}

export function resetPassword(token: string, password: string): void {
  const link = findResetLink(token);
  if (link.expired) {
    throw new ApiError("This link has expired. Ask for a new one.", 410);
  }
  checkNewPassword(password);
  // A link works once.
  link.expired = true;
  turnOffAppAccessOf(link.email);
}

function findInvite(token: string): MockInvite {
  return invites.get(token) ?? notFound("invite");
}

function inviterName(invite: MockInvite): string {
  const inviter = store.agents.find((agent) => agent.id === invite.inviterId);
  return inviter?.name ?? store.workspace.name;
}

function invitedAgent(invite: MockInvite): Agent | undefined {
  return store.agents.find((agent) => agent.id === invite.agentId);
}

/** A pending invite stops working when its teammate is moved to Trash. */
function statusOf(invite: MockInvite): Invite["status"] {
  const agent = invitedAgent(invite);
  if (invite.status === "pending" && (!agent || agent.trashedAt !== null)) {
    return "expired";
  }
  return invite.status;
}

export function getInvite(token: string): Invite {
  const invite = findInvite(token);
  return {
    workspaceName: store.workspace.name,
    inviterName: inviterName(invite),
    email: invite.email,
    status: statusOf(invite),
    hasAccount: emailsWithAccounts.has(invite.email),
  };
}

function checkInviteIsPending(invite: MockInvite): void {
  const status = statusOf(invite);
  if (status === "expired") {
    throw new ApiError("This invite has expired. Ask for a new one.", 410);
  }
  if (status === "accepted") {
    throw new ApiError("This invite was accepted already. Sign in instead.", 409);
  }
}

function checkAccountPassword(password: string): void {
  // Demo rule, as on the sign-in page: any password of 8 or more characters.
  if (password.length < 8) {
    throw new ApiError("That password doesn't match this account. Check it and try again.", 401);
  }
}

export function acceptInvite(token: string, input: AcceptInviteInput): Agent {
  const invite = findInvite(token);
  checkInviteIsPending(invite);
  const agent = invitedAgent(invite) ?? notFound("teammate");
  if (input.kind === "newAccount") {
    checkNewPassword(input.password);
    agent.name = input.name.trim();
  } else {
    checkAccountPassword(input.password);
  }
  agent.status = "active";
  invite.status = "accepted";
  return agent;
}
