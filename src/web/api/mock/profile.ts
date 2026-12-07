import { isStrongPassword } from "../../../shared/passwords";
import { fillSignature, replyGoesByEmail } from "../../../shared/signature";
import type { EmailChangeLink, Profile, Ticket } from "../../../shared/types";
import { isValidEmail } from "../../lib/validation";
import type { ProfilePatch } from "../../../shared/types";
import { ApiError } from "../client";
import { currentAgent, store } from "./store";

/**
 * The signed-in agent's profile. The name, email, photo and job title live on
 * their Agent, so the team list and the top bar show the same ones; the rest lives
 * in store.profile. A real backend would email a confirmation link for a new
 * address; the mock only remembers that one is waiting.
 */

/** The same rule as sign-in's demo: any password of this many characters. */
const DEMO_PASSWORD_LENGTH = 8;

export function presentProfile(): Profile {
  const me = currentAgent();
  return {
    name: me.name,
    email: me.email,
    pendingEmail: store.profile.pendingEmail,
    jobTitle: me.jobTitle,
    avatarUrl: me.avatarUrl,
    signature: store.profile.signature,
  };
}

export function updateProfile(patch: ProfilePatch): Profile {
  const me = currentAgent();
  if (patch.name !== undefined) {
    const name = patch.name.trim();
    if (name === "") {
      throw new ApiError("Enter your name.", 400);
    }
    me.name = name;
  }
  if (patch.jobTitle !== undefined) {
    me.jobTitle = patch.jobTitle.trim();
  }
  if (patch.avatarUrl !== undefined) {
    me.avatarUrl = patch.avatarUrl;
  }
  if (patch.signature !== undefined) {
    store.profile.signature = patch.signature.trim();
  }
  return presentProfile();
}

function isUsedByTeammate(email: string): boolean {
  const me = currentAgent();
  for (const agent of store.agents) {
    if (agent.id !== me.id && agent.email.toLowerCase() === email) {
      return true;
    }
  }
  return false;
}

export function requestEmailChange(newEmail: string, currentPassword: string): Profile {
  if (!isCurrentPassword(currentPassword)) {
    throw new ApiError("That isn't your current password. Check it and try again.", 403);
  }
  const email = newEmail.trim().toLowerCase();
  if (!isValidEmail(email)) {
    throw new ApiError("Enter an email address, like name@company.com.", 400);
  }
  if (email === currentAgent().email.toLowerCase()) {
    throw new ApiError("That's already your email.", 409);
  }
  if (isUsedByTeammate(email)) {
    throw new ApiError("A teammate already uses that address. Choose another one.", 409);
  }
  store.profile.pendingEmail = email;
  return presentProfile();
}

export function resendEmailChange(): Profile {
  if (store.profile.pendingEmail === null) {
    throw new ApiError("There's no email change waiting. Start it again from your profile.", 409);
  }
  return presentProfile();
}

export function cancelEmailChange(): Profile {
  store.profile.pendingEmail = null;
  return presentProfile();
}

function isCurrentPassword(password: string): boolean {
  const saved = store.profile.password;
  if (saved === null) {
    return password.length >= DEMO_PASSWORD_LENGTH;
  }
  return password === saved;
}

/**
 * A new password turns off the person's API keys and connected apps, as on the server.
 * Every key in the demo is the signed-in agent's, so only their password reaches them.
 */
export function turnOffAppAccessOf(email: string): void {
  const me = currentAgent();
  if (me.email.toLowerCase() !== email.toLowerCase()) {
    return;
  }
  store.apiKeys = [];
  store.mcpConnections = store.mcpConnections.filter((connection) => connection.agentName !== me.name);
}

export function changePassword(currentPassword: string, newPassword: string): void {
  if (!isCurrentPassword(currentPassword)) {
    throw new ApiError("That isn't your current password. Check it and try again.", 403);
  }
  if (!isStrongPassword(newPassword)) {
    throw new ApiError("Your new password doesn't meet the rules listed under it.", 400);
  }
  if (newPassword === currentPassword) {
    throw new ApiError("Your new password is the same as your current one. Choose a different one.", 400);
  }
  store.profile.password = newPassword;
  turnOffAppAccessOf(currentAgent().email);
}

/**
 * The signed-in agent's signature, filled in, for a message they are adding
 * to the ticket: only a reply that goes by email gets one. Null for notes,
 * live chat replies, and when they have no signature.
 */
export function signatureForMessage(ticket: Ticket, kind: "reply" | "note"): string | null {
  const signature = store.profile.signature;
  if (kind !== "reply" || !replyGoesByEmail(ticket.chat) || signature === "") {
    return null;
  }
  return fillSignature(signature, { agentName: currentAgent().name, jobTitle: currentAgent().jobTitle, workspaceName: store.workspace.name });
}

/**
 * The confirmation link the email-change email carries. The mock's demo links:
 * /confirm-email/eml_demo confirms whatever change is waiting (and has expired when
 * none is), and /confirm-email/eml_expired has expired.
 */
const EMAIL_CHANGE_DEMO_TOKENS = ["eml_demo", "eml_expired"];

function checkKnownEmailLink(token: string): void {
  if (!EMAIL_CHANGE_DEMO_TOKENS.includes(token)) {
    throw new ApiError("This link doesn't exist or was deleted.", 404);
  }
}

export function getEmailChangeLink(token: string): EmailChangeLink {
  checkKnownEmailLink(token);
  const newEmail = store.profile.pendingEmail;
  if (token === "eml_expired" || newEmail === null) {
    return { status: "expired" };
  }
  return { status: "valid", newEmail };
}

export function confirmEmailChange(token: string): void {
  const link = getEmailChangeLink(token);
  if (link.status === "expired") {
    throw new ApiError("This link has expired. Change your email again from your profile to get a new one.", 410);
  }
  currentAgent().email = link.newEmail;
  store.profile.pendingEmail = null;
}
