import type { ApiClient } from "../client";
import { notBuilt } from "./not-built";

/** The signed-in agent's profile and password, and the account links: password reset and invites. */
export const accountApi: Pick<
  ApiClient,
  | "getProfile"
  | "updateProfile"
  | "requestEmailChange"
  | "resendEmailChange"
  | "cancelEmailChange"
  | "changePassword"
  | "requestPasswordReset"
  | "getPasswordResetLink"
  | "resetPassword"
  | "getInvite"
  | "acceptInvite"
> = {
  getProfile: () => notBuilt("getProfile"),
  updateProfile: () => notBuilt("updateProfile"),
  requestEmailChange: () => notBuilt("requestEmailChange"),
  resendEmailChange: () => notBuilt("resendEmailChange"),
  cancelEmailChange: () => notBuilt("cancelEmailChange"),
  changePassword: () => notBuilt("changePassword"),
  requestPasswordReset: () => notBuilt("requestPasswordReset"),
  getPasswordResetLink: () => notBuilt("getPasswordResetLink"),
  resetPassword: () => notBuilt("resetPassword"),
  getInvite: () => notBuilt("getInvite"),
  acceptInvite: () => notBuilt("acceptInvite"),
};
