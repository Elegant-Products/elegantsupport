import type { Agent, AgentPreferences, SetupChecklist, SignInResult, Workspace } from "../../../shared/types";
import type { ApiClient } from "../client";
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
  signIn: (input) => requestJson<SignInResult>("POST", "/auth/sign-in", input),
  signOut: () => requestJson<void>("POST", "/auth/sign-out"),
  getWorkspace: () => requestJson<Workspace>("GET", "/workspace"),
  updateWorkspace: (patch) => requestJson<Workspace>("PATCH", "/workspace", patch),
  getCurrentAgent: () => requestJson<Agent>("GET", "/me"),
  setAvailability: (availability) => requestJson<Agent>("PUT", "/me/availability", { availability }),
  getPreferences: () => requestJson<AgentPreferences>("GET", "/me/preferences"),
  savePreferences: (preferences) => requestJson<AgentPreferences>("PUT", "/me/preferences", preferences),
  getSetupChecklist: () => requestJson<SetupChecklist>("GET", "/me/setup-checklist"),
  setSetupChecklistDismissed: (dismissed) => requestJson<SetupChecklist>("PUT", "/me/setup-checklist", { dismissed }),
};
