import { Hono } from "hono";
import { z } from "zod";
import type { AgentPreferences, NotificationKind, WorkspacePatch } from "../../shared/types";
import { requirePermission } from "../auth/middleware";
import { getAgent } from "../domain/agents";
import { getPreferences, savePreferences, setAvailability } from "../domain/my-settings";
import { getSetupChecklist, setSetupChecklistDismissed } from "../domain/setup-checklist";
import { updateWorkspace } from "../domain/workspace";
import type { AppEnv } from "../env";
import { imageUrlSchema, timezoneSchema } from "../lib/schemas";
import { jsonBody } from "../lib/validation";

/** The signed-in agent's workspace, and the agent themselves ("me"): availability, preferences and the setup checklist. */
export const workspaceRoutes = new Hono<AppEnv>();

const workspacePatchSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  defaultLanguage: z.string().min(2).max(10).optional(),
  timezone: timezoneSchema.optional(),
  brandColor: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .optional(),
  logoUrl: imageUrlSchema.nullable().optional(),
}) satisfies z.ZodType<WorkspacePatch>;

const availabilitySchema = z.object({ availability: z.enum(["online", "away"]) });

const notificationKinds: NotificationKind[] = [
  "chat_started",
  "customer_message",
  "ticket_assigned",
  "mention",
  "ticket_reopened",
  "snooze_ended",
  "rating_bad",
];

const channelsSchema = z.object({ inApp: z.boolean(), email: z.boolean(), desktop: z.boolean() });

const preferencesSchema = z.object({
  accent: z.enum(["claret", "red", "orange", "amber", "green", "teal", "ocean", "indigo", "plum", "pink", "brown", "graphite"]),
  scheme: z.enum(["light", "dark", "system"]),
  shortcuts: z.record(z.string().max(64), z.string().max(64)),
  sidebarCollapsed: z.boolean(),
  notifications: z.object({
    kinds: z.partialRecord(z.enum(notificationKinds), channelsSchema),
    sound: z.boolean(),
    onlyWhenOnline: z.boolean(),
  }),
}) satisfies z.ZodType<AgentPreferences>;

const dismissedSchema = z.object({ dismissed: z.boolean() });

workspaceRoutes.get("/workspace", (context) => {
  return context.json(context.var.member.workspace);
});

workspaceRoutes.patch("/workspace", requirePermission("manageSettings"), jsonBody(workspacePatchSchema), async (context) => {
  return context.json(await updateWorkspace(context.var.db, context.var.member, context.req.valid("json")));
});

workspaceRoutes.get("/me", async (context) => {
  const member = context.var.member;
  return context.json(await getAgent(context.var.db, member.workspace.id, member.agent.id, new Date()));
});

workspaceRoutes.put("/me/availability", jsonBody(availabilitySchema), async (context) => {
  const { availability } = context.req.valid("json");
  return context.json(await setAvailability(context.var.db, context.var.member, availability, new Date()));
});

workspaceRoutes.get("/me/preferences", async (context) => {
  return context.json(await getPreferences(context.var.db, context.var.member));
});

workspaceRoutes.put("/me/preferences", jsonBody(preferencesSchema), async (context) => {
  return context.json(await savePreferences(context.var.db, context.var.member, context.req.valid("json")));
});

workspaceRoutes.get("/me/setup-checklist", async (context) => {
  return context.json(await getSetupChecklist(context.var.db, context.var.member));
});

workspaceRoutes.put("/me/setup-checklist", jsonBody(dismissedSchema), async (context) => {
  const { dismissed } = context.req.valid("json");
  return context.json(await setSetupChecklistDismissed(context.var.db, context.var.member, dismissed));
});
