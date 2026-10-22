import { Hono } from "hono";
import { z } from "zod";
import { requirePermission } from "../auth/middleware";
import { search } from "../domain/search";
import type { AppEnv } from "../env";
import { queryParams } from "../lib/validation";

/** Search across tickets, messages, customers, articles, saved replies and teammates. */
export const searchRoutes = new Hono<AppEnv>();

const searchSchema = z.object({ q: z.string() });

searchRoutes.get("/search", requirePermission("workTickets"), queryParams(searchSchema), async (context) => {
  return context.json(await search(context.var.db, context.var.member, context.req.valid("query").q));
});
