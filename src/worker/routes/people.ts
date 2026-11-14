import { Hono } from "hono";
import { z } from "zod";
import type { TeamInput } from "../../shared/types";
import { requirePermission } from "../auth/middleware";
import { listAgents, updateAgentRole } from "../domain/agents";
import { getCustomer, listCustomers, listCustomerTickets } from "../domain/customers";
import { inviteAgent, type NewInvite } from "../domain/invites";
import { listTeams, saveTeam } from "../domain/teams";
import { listRoles } from "../domain/workspace";
import type { AppEnv } from "../env";
import { emailSchema } from "../lib/schemas";
import { jsonBody, queryParams } from "../lib/validation";
import { dashboardPage } from "../../shared/pages";

/**
 * People: the team (agents, roles, teams) and customers. Everyone signed in can see
 * the team, since assignee and mention pickers need it; changing it needs manageTeam.
 * Customers go with the inbox, so they need workTickets.
 */
export const peopleRoutes = new Hono<AppEnv>();

const canManageTeam = requirePermission("manageTeam");
const canWorkTickets = requirePermission("workTickets");

const inviteSchema = z.object({
  email: emailSchema,
  roleId: z.string().min(1),
}) satisfies z.ZodType<NewInvite>;

const roleChangeSchema = z.object({ roleId: z.string().min(1) });

const teamSchema = z.object({
  name: z.string().max(100),
  description: z.string().max(500),
  memberIds: z.array(z.string().min(1)).max(500),
}) satisfies z.ZodType<TeamInput>;

const customerSearchSchema = z.object({ search: z.string().max(200).optional(), offset: z.coerce.number().int().min(0).default(0) });

// ---------- The team ----------

peopleRoutes.get("/agents", async (context) => {
  return context.json(await listAgents(context.var.db, context.var.member.workspace.id, new Date()));
});

peopleRoutes.post("/agents", canManageTeam, jsonBody(inviteSchema), async (context) => {
  const input = context.req.valid("json");
  return context.json(await inviteAgent(context.env, context.var.db, context.var.member, input, new Date()), 201);
});

peopleRoutes.put("/agents/:agentId/role", canManageTeam, jsonBody(roleChangeSchema), async (context) => {
  const { roleId } = context.req.valid("json");
  return context.json(await updateAgentRole(context.var.db, context.var.member, context.req.param("agentId"), roleId, new Date()));
});

peopleRoutes.get("/roles", async (context) => {
  return context.json(await listRoles(context.var.db, context.var.member.workspace.id));
});

peopleRoutes.get("/teams", async (context) => {
  return context.json(await listTeams(context.var.db, context.var.member.workspace.id));
});

peopleRoutes.post("/teams", canManageTeam, jsonBody(teamSchema), async (context) => {
  return context.json(await saveTeam(context.var.db, context.var.member, context.req.valid("json"), new Date()), 201);
});

peopleRoutes.put("/teams/:teamId", canManageTeam, jsonBody(teamSchema), async (context) => {
  const input = { ...context.req.valid("json"), id: context.req.param("teamId") };
  return context.json(await saveTeam(context.var.db, context.var.member, input, new Date()));
});

// ---------- Customers ----------

peopleRoutes.get("/customers", canWorkTickets, queryParams(customerSearchSchema), async (context) => {
  const { search, offset } = context.req.valid("query");
  return context.json(await listCustomers(context.var.db, context.var.member, search ?? "", dashboardPage(offset)));
});

peopleRoutes.get("/customers/:customerId", canWorkTickets, async (context) => {
  return context.json(await getCustomer(context.var.db, context.var.member, context.req.param("customerId")));
});

peopleRoutes.get("/customers/:customerId/tickets", canWorkTickets, async (context) => {
  return context.json(await listCustomerTickets(context.var.db, context.var.member, context.req.param("customerId")));
});
