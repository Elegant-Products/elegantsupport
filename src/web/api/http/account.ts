import type { Agent, EmailChangeLink, InstallStatus, Invite, MailboxConfirmationLink, PasswordResetLink, Profile } from "../../../shared/types";
import type { ApiClient } from "../client";
import { requestJson } from "./request";

/** The signed-in agent's profile and password, the account links (password reset, invites, email change, support-address confirmation) and first-run setup. */
export const accountApi: Pick<
  ApiClient,
  | "getProfile"
  | "updateProfile"
  | "requestEmailChange"
  | "resendEmailChange"
  | "cancelEmailChange"
  | "getEmailChangeLink"
  | "confirmEmailChange"
  | "getMailboxConfirmationLink"
  | "confirmMailbox"
  | "changePassword"
  | "requestPasswordReset"
  | "getPasswordResetLink"
  | "resetPassword"
  | "getInvite"
  | "acceptInvite"
  | "getInstallStatus"
  | "setUpInstall"
> = {
  getProfile: () => requestJson<Profile>("GET", "/me/profile"),
  updateProfile: (patch) => requestJson<Profile>("PATCH", "/me/profile", patch),
  requestEmailChange: (newEmail) => requestJson<Profile>("POST", "/me/email-change", { newEmail }),
  resendEmailChange: () => requestJson<Profile>("POST", "/me/email-change/resend"),
  cancelEmailChange: () => requestJson<Profile>("DELETE", "/me/email-change"),
  getEmailChangeLink: (token) => requestJson<EmailChangeLink>("GET", `/account/email-change/${encodeURIComponent(token)}`),
  confirmEmailChange: (token) => requestJson<void>("POST", `/account/email-change/${encodeURIComponent(token)}`),
  getMailboxConfirmationLink: (token) => requestJson<MailboxConfirmationLink>("GET", `/account/mailbox-confirmation/${encodeURIComponent(token)}`),
  confirmMailbox: (token) => requestJson<void>("POST", `/account/mailbox-confirmation/${encodeURIComponent(token)}`),
  changePassword: (input) => requestJson<void>("POST", "/me/password", input),
  requestPasswordReset: (email) => requestJson<void>("POST", "/account/password-reset", { email }),
  getPasswordResetLink: (token) => requestJson<PasswordResetLink>("GET", `/account/password-reset/${encodeURIComponent(token)}`),
  resetPassword: ({ token, password }) => requestJson<void>("POST", `/account/password-reset/${encodeURIComponent(token)}`, { password }),
  getInvite: (token) => requestJson<Invite>("GET", `/invites/${encodeURIComponent(token)}`),
  acceptInvite: (token, input) => requestJson<Agent>("POST", `/invites/${encodeURIComponent(token)}/accept`, input),
  getInstallStatus: () => requestJson<InstallStatus>("GET", "/install"),
  setUpInstall: (input) => requestJson<Agent>("POST", "/install", input),
};
