import { Hono } from "hono";
import { requirePermission } from "../auth/middleware";
import { createTag, listTags } from "../domain/tags";
import type { AppEnv } from "../env";
import { publishLiveEvent } from "../hooks/realtime";
import { newTagSchema } from "../lib/schemas";
import { jsonBody } from "../lib/validation";

/** Tags. Anyone who works tickets can see and create them; they go to Trash through /trash. */
export const tagRoutes = new Hono<AppEnv>();

const canWorkTickets = requirePermission("workTickets");

tagRoutes.get("/tags", canWorkTickets, async (context) => {
  return context.json(await listTags(context.var.db, context.var.member.workspace.id));
});

tagRoutes.post("/tags", canWorkTickets, jsonBody(newTagSchema), async (context) => {
  const tag = await createTag(context.var.db, context.var.member, context.req.valid("json"));
  // Other open dashboards refresh their tag list.
  await publishLiveEvent(context.env, context.var.member.workspace.id, { type: "records_changed", records: "tags" });
  return context.json(tag, 201);
});
