import { Hono } from "hono";
import { z } from "zod";
import type { TagColor } from "../../shared/types";
import { requirePermission } from "../auth/middleware";
import { createTag, listTags } from "../domain/tags";
import type { AppEnv } from "../env";
import { jsonBody } from "../lib/validation";

/** Tags. Anyone who works tickets can see and create them; they go to Trash through /trash. */
export const tagRoutes = new Hono<AppEnv>();

const canWorkTickets = requirePermission("workTickets");

const TAG_NAME_MAX_LENGTH = 30;

const tagColorSchema = z.enum(["claret", "amber", "green", "blue", "slate", "violet"]) satisfies z.ZodType<TagColor>;

const newTagSchema = z.object({
  name: z.string().trim().min(1).max(TAG_NAME_MAX_LENGTH),
  color: tagColorSchema,
});

tagRoutes.get("/tags", canWorkTickets, async (context) => {
  return context.json(await listTags(context.var.db, context.var.member));
});

tagRoutes.post("/tags", canWorkTickets, jsonBody(newTagSchema), async (context) => {
  return context.json(await createTag(context.var.db, context.var.member, context.req.valid("json")), 201);
});
