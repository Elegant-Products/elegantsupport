import { Hono } from "hono";
import { z } from "zod";
import type { AutoCloseSettings, AutomationRuleInput, BusinessHours, TimeRange } from "../../shared/types";
import { requirePermission } from "../auth/middleware";
import { getAutoClose, saveAutoClose } from "../domain/auto-close";
import { listAutomationRules, reorderAutomationRules, saveAutomationRule } from "../domain/automation-rules";
import { getBusinessHours, saveBusinessHours } from "../domain/business-hours";
import type { AppEnv } from "../env";
import { jsonBody } from "../lib/validation";

/** Business hours, automation rules and auto-close. Every member can read them; changing them needs Manage settings. */
export const automationRoutes = new Hono<AppEnv>();

const canManageSettings = requirePermission("manageSettings");

const timeRangeSchema = z.object({ start: z.string(), end: z.string() }) satisfies z.ZodType<TimeRange>;

const businessHoursSchema = z.object({
  timezone: z.string().min(1),
  days: z.object({
    monday: z.array(timeRangeSchema),
    tuesday: z.array(timeRangeSchema),
    wednesday: z.array(timeRangeSchema),
    thursday: z.array(timeRangeSchema),
    friday: z.array(timeRangeSchema),
    saturday: z.array(timeRangeSchema),
    sunday: z.array(timeRangeSchema),
  }),
  holidays: z.array(z.object({ date: z.string(), name: z.string() })),
  awayReply: z.object({ enabled: z.boolean(), body: z.string() }),
}) satisfies z.ZodType<BusinessHours>;

const conditionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("mailbox"), mailboxId: z.string().min(1) }),
  z.object({ kind: z.literal("channel"), channel: z.enum(["email", "widget", "chat"]) }),
  z.object({ kind: z.literal("tag"), tagId: z.string().min(1) }),
  z.object({ kind: z.literal("subjectContains"), text: z.string() }),
  z.object({ kind: z.literal("emailDomain"), domain: z.string() }),
  z.object({ kind: z.literal("businessHours"), open: z.boolean() }),
]);

const assigneeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("agent"), agentId: z.string().min(1) }),
  z.object({ kind: z.literal("team"), teamId: z.string().min(1) }),
]);

const actionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("assign"), to: assigneeSchema }),
  z.object({ kind: z.literal("addTag"), tagId: z.string().min(1) }),
  z.object({ kind: z.literal("setPriority"), priority: z.enum(["low", "normal", "high", "urgent"]) }),
  z.object({ kind: z.literal("setStatus"), status: z.enum(["open", "pending", "closed"]) }),
  z.object({ kind: z.literal("sendSavedReply"), savedReplyId: z.string().min(1) }),
]);

const ruleInputSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string(),
  enabled: z.boolean(),
  trigger: z.enum(["conversation_created", "customer_replied", "status_changed"]),
  conditions: z.array(conditionSchema),
  actions: z.array(actionSchema),
}) satisfies z.ZodType<AutomationRuleInput>;

const ruleOrderSchema = z.object({ ruleIds: z.array(z.string().min(1)) });

const autoCloseSchema = z.object({ enabled: z.boolean(), days: z.number() }) satisfies z.ZodType<AutoCloseSettings>;

// ---------- Business hours ----------

automationRoutes.get("/settings/business-hours", async (context) => {
  return context.json(await getBusinessHours(context.var.db, context.var.member.workspace));
});

automationRoutes.put("/settings/business-hours", canManageSettings, jsonBody(businessHoursSchema), async (context) => {
  const hours = context.req.valid("json");
  return context.json(await saveBusinessHours(context.var.db, context.var.member.workspace, hours, new Date()));
});

// ---------- Rules ----------

automationRoutes.get("/automation-rules", async (context) => {
  return context.json(await listAutomationRules(context.var.db, context.var.member.workspace.id));
});

automationRoutes.post("/automation-rules", canManageSettings, jsonBody(ruleInputSchema), async (context) => {
  return context.json(await saveAutomationRule(context.var.db, context.var.member.workspace.id, context.req.valid("json")));
});

automationRoutes.put("/automation-rules/order", canManageSettings, jsonBody(ruleOrderSchema), async (context) => {
  const { ruleIds } = context.req.valid("json");
  return context.json(await reorderAutomationRules(context.var.db, context.var.member.workspace.id, ruleIds));
});

// ---------- Auto-close ----------

automationRoutes.get("/settings/auto-close", async (context) => {
  return context.json(await getAutoClose(context.var.db, context.var.member.workspace.id));
});

automationRoutes.put("/settings/auto-close", canManageSettings, jsonBody(autoCloseSchema), async (context) => {
  const settings = context.req.valid("json");
  return context.json(await saveAutoClose(context.env, context.var.db, context.var.member.workspace.id, settings, new Date()));
});
