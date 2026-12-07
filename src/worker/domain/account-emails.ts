import { and, eq, isNull } from "drizzle-orm";
import type { Id } from "../../shared/types";
import { hashToken, randomToken } from "../auth/tokens";
import type { Db } from "../db/client";
import { emailChanges, invites, mailboxConfirmations, passwordResets } from "../db/schema";
import type { SystemEmail } from "../hooks/email";
import { appOrigin } from "../lib/app-url";

/**
 * The account emails: an invite, a password reset link, an email-change confirmation
 * and a mailbox's support-address confirmation. Each link points at the dashboard page
 * that opens it. English only
 * for now, like the API's messages.
 *
 * The link's token is made when the email is sent, not when it is asked for: the
 * domain stores the link's row without a token and queues an AccountEmail that names
 * the row (sendAccountEmail in hooks/email.ts). The job then makes a fresh token,
 * stores only its SHA-256 on the row, and puts the token in the email. So the token is
 * never at rest anywhere, not even in the queued job. A job that runs again makes a
 * new token, and the earlier one stops working.
 */

export type AccountEmail =
  | { kind: "invite"; workspaceId: Id; to: string; inviteId: Id; inviterName: string; workspaceName: string }
  | { kind: "passwordReset"; workspaceId: Id; to: string; resetId: Id }
  | { kind: "emailChange"; workspaceId: Id; to: string; changeId: Id; currentEmail: string }
  | { kind: "mailboxConfirmation"; workspaceId: Id; to: string; confirmationId: Id; workspaceName: string };

type InviteEmail = Extract<AccountEmail, { kind: "invite" }>;
type PasswordResetEmail = Extract<AccountEmail, { kind: "passwordReset" }>;
type EmailChangeEmail = Extract<AccountEmail, { kind: "emailChange" }>;
type MailboxConfirmationEmail = Extract<AccountEmail, { kind: "mailboxConfirmation" }>;

function inviteEmail(email: InviteEmail, link: string): SystemEmail {
  return {
    workspaceId: email.workspaceId,
    to: email.to,
    subject: `${email.inviterName} invited you to ${email.workspaceName} on Elegant Support`,
    text: [
      `${email.inviterName} invited you to answer support with them in ${email.workspaceName}.`,
      `Accept the invite: ${link}`,
      "The link works for 7 days. If you weren't expecting this, you can ignore this email.",
    ].join("\n\n"),
  };
}

function passwordResetEmail(email: PasswordResetEmail, link: string): SystemEmail {
  return {
    workspaceId: email.workspaceId,
    to: email.to,
    subject: "Reset your Elegant Support password",
    text: [
      `Someone asked to reset the password for ${email.to}.`,
      `Choose a new password: ${link}`,
      "The link works once, for an hour. If it wasn't you, ignore this email and your password stays as it is.",
    ].join("\n\n"),
  };
}

function emailChangeEmail(email: EmailChangeEmail, link: string): SystemEmail {
  return {
    workspaceId: email.workspaceId,
    to: email.to,
    subject: "Confirm your new email address",
    text: [
      `Confirm that ${email.to} is your new email address for Elegant Support: ${link}`,
      `Until you do, you keep signing in with ${email.currentEmail}. The link works for 24 hours.`,
      "If you didn't ask for this, ignore this email and nothing changes.",
    ].join("\n\n"),
  };
}

/**
 * To the current address when someone signed in to the account asks to change it. It
 * carries no link, so it goes as a system email (sendSystemEmail).
 */
export function emailChangeRequestedNotice(workspaceId: Id, currentEmail: string, newEmail: string): SystemEmail {
  return {
    workspaceId,
    to: currentEmail,
    subject: "A change to your sign-in email was requested",
    text: [
      `Someone signed in to your Elegant Support account asked to change its email from ${currentEmail} to ${newEmail}.`,
      `Nothing changes until the link sent to ${newEmail} is opened.`,
      "If this was you, there's nothing to do. If it wasn't, sign in, cancel the change from your profile and change your password.",
    ].join("\n\n"),
  };
}

function mailboxConfirmationEmail(email: MailboxConfirmationEmail, link: string): SystemEmail {
  return {
    workspaceId: email.workspaceId,
    to: email.to,
    subject: `Confirm ${email.to} for ${email.workspaceName}`,
    text: [
      `Someone at ${email.workspaceName} added ${email.to} as a support address on Elegant Support. Confirm it so their replies to customers can be sent from it: ${link}`,
      "The link works for 24 hours.",
      "If you don't know about this, ignore this email: nothing is sent from this address until it's confirmed.",
    ].join("\n\n"),
  };
}

// ---------- Sending: a fresh token on the link's row ----------

/** A new token for a link, and the SHA-256 its row keeps. */
async function newLinkToken(): Promise<{ token: string; tokenHash: string }> {
  const token = randomToken();
  return { token, tokenHash: await hashToken(token) };
}

/** An invite that hasn't been accepted. */
async function composeInvite(env: Env, db: Db, email: InviteEmail): Promise<SystemEmail | null> {
  const { token, tokenHash } = await newLinkToken();
  const updated = await db
    .update(invites)
    .set({ tokenHash })
    .where(and(eq(invites.id, email.inviteId), isNull(invites.acceptedAt)))
    .returning({ id: invites.id });
  if (updated.length === 0) {
    return null;
  }
  return inviteEmail(email, `${appOrigin(env)}/invite/${token}`);
}

/** A reset link that hasn't been used, nor retired by another one being used. */
async function composePasswordReset(env: Env, db: Db, email: PasswordResetEmail): Promise<SystemEmail | null> {
  const { token, tokenHash } = await newLinkToken();
  const updated = await db
    .update(passwordResets)
    .set({ tokenHash })
    .where(and(eq(passwordResets.id, email.resetId), isNull(passwordResets.usedAt)))
    .returning({ id: passwordResets.id });
  if (updated.length === 0) {
    return null;
  }
  return passwordResetEmail(email, `${appOrigin(env)}/reset-password/${token}`);
}

/** An email change still waiting: not cancelled, confirmed or replaced by a newer one. */
async function composeEmailChange(env: Env, db: Db, email: EmailChangeEmail): Promise<SystemEmail | null> {
  const { token, tokenHash } = await newLinkToken();
  const updated = await db.update(emailChanges).set({ tokenHash }).where(eq(emailChanges.id, email.changeId)).returning({ id: emailChanges.id });
  if (updated.length === 0) {
    return null;
  }
  return emailChangeEmail(email, `${appOrigin(env)}/confirm-email/${token}`);
}

/** A support-address confirmation still waiting: not confirmed or replaced by a newer one. */
async function composeMailboxConfirmation(env: Env, db: Db, email: MailboxConfirmationEmail): Promise<SystemEmail | null> {
  const { token, tokenHash } = await newLinkToken();
  const updated = await db
    .update(mailboxConfirmations)
    .set({ tokenHash })
    .where(eq(mailboxConfirmations.id, email.confirmationId))
    .returning({ id: mailboxConfirmations.id });
  if (updated.length === 0) {
    return null;
  }
  return mailboxConfirmationEmail(email, `${appOrigin(env)}/confirm-mailbox/${token}`);
}

/**
 * Gives the link's row a fresh token and writes the email around it. Null when the link
 * is gone or already used: nothing to send.
 */
export async function composeAccountEmail(env: Env, db: Db, email: AccountEmail): Promise<SystemEmail | null> {
  switch (email.kind) {
    case "invite":
      return composeInvite(env, db, email);
    case "passwordReset":
      return composePasswordReset(env, db, email);
    case "emailChange":
      return composeEmailChange(env, db, email);
    case "mailboxConfirmation":
      return composeMailboxConfirmation(env, db, email);
  }
}
