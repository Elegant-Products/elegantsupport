import { Hono } from "hono";
import { deleteForever, listTrash, moveToTrash, restoreAllFromTrash, restoreFromTrash, type TrashedRecord, type TrashKindRules } from "../domain/trash";
import { announceTrashChange, findTrashKind } from "../domain/trash-kinds";
import type { AppEnv } from "../env";
import { RequestError } from "../lib/errors";

/**
 * Trash, the same calls for every kind: PUT moves a record in, POST …/restore brings
 * it back, DELETE removes it for good. Who may do it depends on the kind (trash-kinds.ts).
 */
export const trashRoutes = new Hono<AppEnv>();

function rulesFor(kind: string): TrashKindRules<TrashedRecord> {
  const rules = findTrashKind(kind);
  if (!rules) {
    throw new RequestError(404, "This kind of item can't go to Trash here.");
  }
  return rules;
}

trashRoutes.get("/trash/:kind", async (context) => {
  return context.json(await listTrash(context.var.db, context.var.member, rulesFor(context.req.param("kind"))));
});

trashRoutes.put("/trash/:kind/:id", async (context) => {
  const kind = context.req.param("kind");
  const rules = rulesFor(kind);
  await moveToTrash(context.env, context.var.db, context.var.member, rules, context.req.param("id"), new Date());
  await announceTrashChange(context.env, context.var.member.workspace.id, kind);
  return context.body(null, 204);
});

trashRoutes.post("/trash/:kind/restore-all", async (context) => {
  const kind = context.req.param("kind");
  const rules = rulesFor(kind);
  const result = await restoreAllFromTrash(context.env, context.var.db, context.var.member, rules, new Date());
  await announceTrashChange(context.env, context.var.member.workspace.id, kind);
  return context.json(result);
});

trashRoutes.post("/trash/:kind/:id/restore", async (context) => {
  const kind = context.req.param("kind");
  const rules = rulesFor(kind);
  await restoreFromTrash(context.env, context.var.db, context.var.member, rules, context.req.param("id"), new Date());
  await announceTrashChange(context.env, context.var.member.workspace.id, kind);
  return context.body(null, 204);
});

trashRoutes.delete("/trash/:kind/:id", async (context) => {
  const kind = context.req.param("kind");
  const rules = rulesFor(kind);
  await deleteForever(context.env, context.var.db, context.var.member, rules, context.req.param("id"));
  await announceTrashChange(context.env, context.var.member.workspace.id, kind);
  return context.body(null, 204);
});
