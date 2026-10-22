import { Hono } from "hono";
import { z } from "zod";
import type { SatisfactionSettings } from "../../shared/types";
import { requirePermission } from "../auth/middleware";
import { getSatisfactionSettings, listCustomerRatings, saveSatisfactionSettings } from "../domain/satisfaction";
import type { AppEnv } from "../env";
import { jsonBody } from "../lib/validation";

/** Satisfaction settings, and a customer's ratings for their page. */
export const satisfactionRoutes = new Hono<AppEnv>();

const satisfactionSchema = z.object({
  enabled: z.boolean(),
  question: z.string(),
  askForComment: z.boolean(),
  delayHours: z.number(),
}) satisfies z.ZodType<SatisfactionSettings>;

satisfactionRoutes.get("/settings/satisfaction", async (context) => {
  return context.json(await getSatisfactionSettings(context.var.db, context.var.member.workspace.id));
});

satisfactionRoutes.put("/settings/satisfaction", requirePermission("manageSettings"), jsonBody(satisfactionSchema), async (context) => {
  const settings = context.req.valid("json");
  return context.json(await saveSatisfactionSettings(context.var.db, context.var.member.workspace.id, settings, new Date()));
});

satisfactionRoutes.get("/customers/:customerId/ratings", requirePermission("workTickets"), async (context) => {
  return context.json(await listCustomerRatings(context.var.db, context.var.member.workspace.id, context.req.param("customerId")));
});
