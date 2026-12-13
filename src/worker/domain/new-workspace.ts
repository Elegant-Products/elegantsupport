import { DEFAULT_AGENT_PREFERENCES } from "../../shared/agent-preferences";
import { BUILT_IN_ROLES, OWNER_ROLE_ID } from "../../shared/roles";
import type { Id } from "../../shared/types";
import type { Db, Statement } from "../db/client";
import { agents, kbCategories, roles, workspaces } from "../db/schema";
import { builtInRolePermissions } from "../auth/permissions";
import { newId } from "../lib/ids";
import { isoTime } from "../lib/time";

/**
 * What a workspace has the moment it is created, the same as the mock's new
 * workspace (web/api/mock/new-workspace.ts): its owner, the built-in roles and one
 * knowledge base category, so the first article has somewhere to go. Settings start
 * as their defaults, which is no row at all. A self-hosted install's first-run setup
 * uses it, and so can the cloud's sign-up.
 */

export interface NewWorkspace {
  name: string;
  timezone: string;
  /** The person who becomes its owner. Their users row exists already, or is written in the same batch before these statements. */
  ownerUserId: Id;
}

export interface NewWorkspaceStatements {
  workspaceId: Id;
  ownerAgentId: Id;
  statements: Statement[];
}

const DEFAULT_LANGUAGE = "en";
/** The help centre's and widget's colour until the owner picks one in Settings → Branding. */
const DEFAULT_BRAND_COLOR = "#9b2242"; // Elegant Support's claret

export function newWorkspaceStatements(db: Db, input: NewWorkspace, now: Date): NewWorkspaceStatements {
  const workspaceId = newId("ws");
  const ownerAgentId = newId("ag");
  const createdAt = isoTime(now);
  const statements: Statement[] = [
    db.insert(workspaces).values({
      id: workspaceId,
      name: input.name,
      defaultLanguage: DEFAULT_LANGUAGE,
      timezone: input.timezone,
      brandColor: DEFAULT_BRAND_COLOR,
      logoUrl: null,
      createdAt,
    }),
  ];
  for (const role of BUILT_IN_ROLES) {
    const permissions = builtInRolePermissions(role.id);
    statements.push(db.insert(roles).values({ ...role, permissions, workspaceId, builtIn: true, trashedAt: null }));
  }
  statements.push(
    db.insert(agents).values({
      id: ownerAgentId,
      workspaceId,
      userId: input.ownerUserId,
      roleId: OWNER_ROLE_ID,
      status: "active",
      availability: "online",
      signature: "",
      preferences: DEFAULT_AGENT_PREFERENCES,
      setupChecklistDismissed: false,
      createdAt,
      trashedAt: null,
    }),
  );
  statements.push(
    db.insert(kbCategories).values({
      id: newId("kc"),
      workspaceId,
      name: "Getting started",
      slug: "getting-started",
      description: "",
      icon: "rocket",
      position: 0,
    }),
  );
  return { workspaceId, ownerAgentId, statements };
}
