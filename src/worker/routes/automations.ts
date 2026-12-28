import { Hono } from "hono";
import { requirePermission } from "../auth/middleware";
import { getAutoClose, saveAutoClose } from "../domain/auto-close";
import { listAutomationRules, reorderAutomationRules, saveAutomationRule } from "../domain/automation-rules";
import { getBusinessHours, saveBusinessHours } from "../domain/business-hours";
import type { AppEnv } from "../env";
import { autoCloseSchema, automationRuleInputSchema, automationRuleOrderSchema, businessHoursChangesSchema } from "../lib/schemas";
import { jsonBody } from "../lib/validation";

/** Business hours, automation rules and auto-close. Every member can read them; changing them needs Manage settings. */
export const automationRoutes = new Hono<AppEnv>();

const canManageSettings = requirePermission("manageSettings");

// ---------- Business hours ----------

automationRoutes.get("/settings/business-hours", async (context) => {
  return context.json(await getBusinessHours(context.var.db, context.var.member.workspace));
});

automationRoutes.put("/settings/business-hours", canManageSettings, jsonBody(businessHoursChangesSchema), async (context) => {
  const hours = context.req.valid("json");
  return context.json(await saveBusinessHours(context.var.db, context.var.member.workspace, hours, new Date()));
});

// ---------- Rules ----------

automationRoutes.get("/automation-rules", async (context) => {
  return context.json(await listAutomationRules(context.var.db, context.var.member.workspace.id));
});

automationRoutes.post("/automation-rules", canManageSettings, jsonBody(automationRuleInputSchema), async (context) => {
  return context.json(await saveAutomationRule(context.var.db, context.var.member.workspace.id, context.req.valid("json")));
});

automationRoutes.put("/automation-rules/order", canManageSettings, jsonBody(automationRuleOrderSchema), async (context) => {
  const { ruleIds } = context.req.valid("json");
  return context.json(await reorderAutomationRules(context.var.db, context.var.member.workspace.id, ruleIds));
});

// ---------- Auto-close ----------

automationRoutes.get("/settings/auto-close", async (context) => {
  return context.json(await getAutoClose(context.var.db, context.var.member.workspace.id));
});

automationRoutes.put("/settings/auto-close", canManageSettings, jsonBody(autoCloseSchema.partial()), async (context) => {
  const settings = context.req.valid("json");
  return context.json(await saveAutoClose(context.var.db, context.var.member.workspace.id, settings, new Date()));
});
