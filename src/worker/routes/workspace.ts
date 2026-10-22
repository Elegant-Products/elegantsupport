import { Hono } from "hono";
import { getAgent } from "../domain/agents";
import type { AppEnv } from "../env";

/** The signed-in agent's workspace, and the agent themselves ("me"). */
export const workspaceRoutes = new Hono<AppEnv>();

workspaceRoutes.get("/workspace", (context) => {
  return context.json(context.var.member.workspace);
});

workspaceRoutes.get("/me", async (context) => {
  const member = context.var.member;
  return context.json(await getAgent(context.var.db, member.workspace.id, member.agent.id, new Date()));
});
