import type { Id } from "../../shared/types";
import type { SystemEmail } from "../hooks/email";

/**
 * The account emails: an invite, a password reset link and an email-change
 * confirmation. Each link points at the dashboard page that opens it. English only
 * for now, like the API's messages; the email area sends them (hooks/email.ts).
 */

export function inviteEmail(input: { workspaceId: Id; to: string; inviterName: string; workspaceName: string; link: string }): SystemEmail {
  return {
    workspaceId: input.workspaceId,
    to: input.to,
    subject: `${input.inviterName} invited you to ${input.workspaceName} on ElegantSupport`,
    text: [
      `${input.inviterName} invited you to answer support with them in ${input.workspaceName}.`,
      `Accept the invite: ${input.link}`,
      "The link works for 7 days. If you weren't expecting this, you can ignore this email.",
    ].join("\n\n"),
  };
}

export function passwordResetEmail(input: { workspaceId: Id; to: string; link: string }): SystemEmail {
  return {
    workspaceId: input.workspaceId,
    to: input.to,
    subject: "Reset your ElegantSupport password",
    text: [
      `Someone asked to reset the password for ${input.to}.`,
      `Choose a new password: ${input.link}`,
      "The link works once, for an hour. If it wasn't you, ignore this email and your password stays as it is.",
    ].join("\n\n"),
  };
}

export function emailChangeEmail(input: { workspaceId: Id; to: string; currentEmail: string; link: string }): SystemEmail {
  return {
    workspaceId: input.workspaceId,
    to: input.to,
    subject: "Confirm your new email address",
    text: [
      `Confirm that ${input.to} is your new email address for ElegantSupport: ${input.link}`,
      `Until you do, you keep signing in with ${input.currentEmail}. The link works for 24 hours.`,
      "If you didn't ask for this, ignore this email and nothing changes.",
    ].join("\n\n"),
  };
}
