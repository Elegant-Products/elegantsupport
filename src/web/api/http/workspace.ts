import type { Agent, Workspace } from "../../../shared/types";
import type { ApiClient } from "../client";
import { notBuilt } from "./not-built";
import { requestJson } from "./request";

/** Signing in and out, the workspace, the signed-in agent and their own settings. */
export const workspaceApi: Pick<
  ApiClient,
  | "signIn"
  | "signOut"
  | "getWorkspace"
  | "updateWorkspace"
  | "getCurrentAgent"
  | "setAvailability"
  | "getPreferences"
  | "savePreferences"
  | "getSetupChecklist"
  | "setSetupChecklistDismissed"
> = {
  signIn: (input) => requestJson<Agent>("POST", "/auth/sign-in", input),
  signOut: () => requestJson<void>("POST", "/auth/sign-out"),
  getWorkspace: () => requestJson<Workspace>("GET", "/workspace"),
  updateWorkspace: () => notBuilt("updateWorkspace"),
  getCurrentAgent: () => requestJson<Agent>("GET", "/me"),
  setAvailability: () => notBuilt("setAvailability"),
  getPreferences: () => notBuilt("getPreferences"),
  savePreferences: () => notBuilt("savePreferences"),
  getSetupChecklist: () => notBuilt("getSetupChecklist"),
  setSetupChecklistDismissed: () => notBuilt("setSetupChecklistDismissed"),
};
