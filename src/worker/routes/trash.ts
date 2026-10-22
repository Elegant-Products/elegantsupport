import { Hono } from "hono";
import { z } from "zod";
import type { TrashKind } from "../../shared/types";
import { deleteForever, listTrash, moveToTrash, restoreAllFromTrash, restoreFromTrash } from "../domain/trash";
import { trashKinds } from "../domain/trash-kinds";
import type { AppEnv } from "../env";
import { RequestError } from "../lib/errors";

/**
 * Trash, the same calls for every kind: PUT moves a record in, POST …/restore brings
 * it back, DELETE removes it for good. Who may do it depends on the kind (trash-kinds.ts).
 */
export const trashRoutes = new Hono<AppEnv>();

const trashKindSchema = z.enum([
  "conversation",
  "article",
  "savedReply",
  "customer",
  "tag",
  "team",
  "agent",
  "webhookEndpoint",
  "automationRule",
]) satisfies z.ZodType<TrashKind>;

function rulesFor(kind: string) {
  const parsed = trashKindSchema.safeParse(kind);
  if (!parsed.success) {
    throw new RequestError(404, "This kind of item can't go to Trash here.");
  }
  return trashKinds[parsed.data];
}

trashRoutes.get("/trash/:kind", async (context) => {
  return context.json(await listTrash(context.var.db, context.var.member, rulesFor(context.req.param("kind"))));
});

trashRoutes.put("/trash/:kind/:id", async (context) => {
  const rules = rulesFor(context.req.param("kind"));
  await moveToTrash(context.env, context.var.db, context.var.member, rules, context.req.param("id"), new Date());
  return context.body(null, 204);
});

trashRoutes.post("/trash/:kind/restore-all", async (context) => {
  const rules = rulesFor(context.req.param("kind"));
  await restoreAllFromTrash(context.env, context.var.db, context.var.member, rules, new Date());
  return context.body(null, 204);
});

trashRoutes.post("/trash/:kind/:id/restore", async (context) => {
  const rules = rulesFor(context.req.param("kind"));
  await restoreFromTrash(context.env, context.var.db, context.var.member, rules, context.req.param("id"), new Date());
  return context.body(null, 204);
});

trashRoutes.delete("/trash/:kind/:id", async (context) => {
  const rules = rulesFor(context.req.param("kind"));
  await deleteForever(context.env, context.var.db, context.var.member, rules, context.req.param("id"));
  return context.body(null, 204);
});
