import { z } from "zod";
import { defineTool, type McpTool } from "./tool";

const listWorkspaces = defineTool({
  name: "list_workspaces",
  title: "List workspaces",
  description: "The workspaces you can work in: each one's id, name, and your role there.",
  input: z.object({}),
  readOnly: true,
  destructive: false,
  openWorld: false,
  permission: null,
  outsideWorkspaces: true,
  run: async ({ members }) => {
    const workspaces = [];
    for (const { workspace, role } of members) {
      workspaces.push({ id: workspace.id, name: workspace.name, role: role.name });
    }
    return { workspaces };
  },
});

export const workspaceTools: McpTool[] = [listWorkspaces];
