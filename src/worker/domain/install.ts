import { count, sql } from "drizzle-orm";
import { isStrongPassword, MIN_PASSWORD_LENGTH } from "../../shared/passwords";
import type { InstallSetupInput, InstallStatus } from "../../shared/types";
import { hashPassword } from "../auth/passwords";
import { runTogether, type Db, type Statement } from "../db/client";
import { users, workspaces } from "../db/schema";
import { newId } from "../lib/ids";
import { RequestError } from "../lib/errors";
import { isoTime } from "../lib/time";
import type { SignedIn } from "./auth";
import { isFirstRunSetupOpen } from "../extensions";
import { saveAppOriginStatement } from "../lib/app-url";
import { newWorkspaceStatements } from "./new-workspace";

/**
 * The first run of a self-hosted install: while the database has no workspace,
 * anyone who opens /setup creates it and becomes its owner. Once a workspace exists
 * setup is closed for good, and new people join by invite. A host that creates
 * workspaces its own way (the cloud's sign-up) closes it with closeFirstRunSetup.
 */

const ALREADY_SET_UP = "This install is set up already. Sign in instead, or ask its owner for an invite.";

async function hasWorkspace(db: Db): Promise<boolean> {
  const [row] = await db.select({ workspaces: count() }).from(workspaces);
  return row.workspaces > 0;
}

const NO_FIRST_RUN_SETUP = "This server creates workspaces when people sign up. Sign in, or sign up for a new workspace.";

export async function getInstallStatus(db: Db): Promise<InstallStatus> {
  if (!isFirstRunSetupOpen()) {
    return { needsSetup: false };
  }
  return { needsSetup: !(await hasWorkspace(db)) };
}

function checkInput(input: InstallSetupInput): void {
  if (input.workspaceName.trim() === "") {
    throw new RequestError(400, "Enter a name for your workspace.");
  }
  if (input.name.trim() === "") {
    throw new RequestError(400, "Enter your name.");
  }
  if (!isStrongPassword(input.password)) {
    throw new RequestError(400, `Your password needs at least ${MIN_PASSWORD_LENGTH} characters, a letter and a number.`);
  }
}

/**
 * A statement that inserts nothing while there's no workspace, and breaks the unique
 * id (so its whole batch fails) once there is one. D1 runs a batch as one transaction,
 * so two people submitting setup at the same moment can't both create a workspace.
 */
function failsOnceAWorkspaceExists(db: Db): Statement {
  return db.run(sql`INSERT INTO workspaces SELECT * FROM workspaces LIMIT 1`);
}

/**
 * Creates the workspace, its owner's account and their place in it, all at once, and saves
 * the address setup was opened on (`origin`) as the install's address while APP_URL is
 * empty (lib/app-url.ts). The route then signs the owner in.
 */
export async function setUpInstall(db: Db, input: InstallSetupInput, origin: string, now: Date): Promise<SignedIn> {
  if (!isFirstRunSetupOpen()) {
    throw new RequestError(409, NO_FIRST_RUN_SETUP);
  }
  if (await hasWorkspace(db)) {
    throw new RequestError(409, ALREADY_SET_UP);
  }
  checkInput(input);
  const userId = newId("us");
  const owner = db.insert(users).values({
    id: userId,
    email: input.email.trim().toLowerCase(),
    name: input.name.trim(),
    jobTitle: "",
    avatarUrl: null,
    pendingEmail: null,
    passwordHash: await hashPassword(input.password),
    createdAt: isoTime(now),
  });
  const workspace = newWorkspaceStatements(db, { name: input.workspaceName.trim(), timezone: input.timezone, ownerUserId: userId }, now);
  try {
    await runTogether(db, [failsOnceAWorkspaceExists(db), owner, ...workspace.statements, saveAppOriginStatement(db, origin, now)]);
  } catch (error) {
    if (await hasWorkspace(db)) {
      throw new RequestError(409, ALREADY_SET_UP);
    }
    throw error;
  }
  return { userId, agentId: workspace.ownerAgentId, workspaceId: workspace.workspaceId };
}
