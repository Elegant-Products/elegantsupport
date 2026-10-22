import { isStrongPassword, MIN_PASSWORD_LENGTH } from "../../../shared/passwords";
import type { Agent, InstallSetupInput, InstallStatus } from "../../../shared/types";
import { ApiError } from "../client";
import { emptyForNewWorkspace } from "./new-workspace";
import { currentAgent, store } from "./store";
import { readUrlSwitch } from "./url-switch";

/**
 * The first-run setup of a self-hosted install. The mock always has its example
 * workspace, so setup is closed, unless ?install=new starts it as a brand-new install
 * with no workspace yet; ?install= goes back. Setting it up empties the example down
 * to a new workspace, as the server would create one.
 */

const ALREADY_SET_UP = "This install is set up already. Sign in instead, or ask its owner for an invite.";

let setUpThisVisit = false;

function startsAsNewInstall(): boolean {
  return readUrlSwitch("install", "es-mock-install") === "new";
}

export function installStatus(): InstallStatus {
  return { needsSetup: startsAsNewInstall() && !setUpThisVisit };
}

export function setUpInstall(input: InstallSetupInput): Agent {
  if (!installStatus().needsSetup) {
    throw new ApiError(ALREADY_SET_UP, 409);
  }
  if (!isStrongPassword(input.password)) {
    throw new ApiError(`Your password needs at least ${MIN_PASSWORD_LENGTH} characters, a letter and a number.`, 400);
  }
  emptyForNewWorkspace(store);
  store.workspace = { ...store.workspace, name: input.workspaceName.trim(), timezone: input.timezone };
  const owner = currentAgent();
  owner.name = input.name.trim();
  owner.email = input.email.trim().toLowerCase();
  setUpThisVisit = true;
  return owner;
}
