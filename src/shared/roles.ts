import type { BuiltInRoleId, Permission } from "./types";

/**
 * Owner, Admin and Agent: the roles every workspace has, and what each may do in the
 * open app. The Worker writes them into every new workspace, and the demo seed and the
 * mock use them too, so there is one list. An extension's permissions are added to
 * them where it registers each one (worker/auth/permissions.ts). The dashboard shows their names and descriptions
 * from people.json (roles.<id>), in the reader's language; the English ones here are
 * what the database keeps.
 */

export interface BuiltInRole {
  id: BuiltInRoleId;
  name: string;
  description: string;
  permissions: Permission[];
}

/** The one role nobody can be given or lose. Each workspace has exactly one owner. */
export const OWNER_ROLE_ID: BuiltInRoleId = "owner";

export const BUILT_IN_ROLES: BuiltInRole[] = [
  {
    id: "owner",
    name: "Owner",
    description: "Everything, and the workspace is theirs: nobody can change their role.",
    permissions: ["manageTeam", "manageSettings", "editKnowledgeBase", "workTickets", "deleteTickets", "exportData", "changeLicences"],
  },
  {
    id: "admin",
    name: "Admin",
    description: "Everything: the team, settings, the knowledge base and every ticket.",
    permissions: ["manageTeam", "manageSettings", "editKnowledgeBase", "workTickets", "deleteTickets", "exportData", "changeLicences"],
  },
  {
    id: "agent",
    name: "Agent",
    description: "Answers tickets and chats.",
    permissions: ["workTickets"],
  },
];
