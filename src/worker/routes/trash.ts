import { Hono } from "hono";
import { z } from "zod";
import type { Id, LiveRecords, TrashKind } from "../../shared/types";
import { deleteForever, listTrash, moveToTrash, restoreAllFromTrash, restoreFromTrash } from "../domain/trash";
import { trashKinds } from "../domain/trash-kinds";
import type { AppEnv } from "../env";
import { publishLiveEvent } from "../hooks/realtime";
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

function kindOf(kind: string): TrashKind {
  const parsed = trashKindSchema.safeParse(kind);
  if (!parsed.success) {
    throw new RequestError(404, "This kind of item can't go to Trash here.");
  }
  return parsed.data;
}

/** The lists a Trash action changes: Trash itself, and the kind's own list when a dashboard keeps one. */
function listsChangedBy(kind: TrashKind): LiveRecords[] {
  if (kind === "tag") {
    return ["trash", "tags"];
  }
  if (kind === "savedReply") {
    return ["trash", "savedReplies"];
  }
  return ["trash"];
}

/** Other open dashboards refresh what the Trash action changed. */
async function announceTrashChange(env: Env, workspaceId: Id, kind: TrashKind): Promise<void> {
  for (const records of listsChangedBy(kind)) {
    await publishLiveEvent(env, workspaceId, { type: "records_changed", records });
  }
}

trashRoutes.get("/trash/:kind", async (context) => {
  return context.json(await listTrash(context.var.db, context.var.member, trashKinds[kindOf(context.req.param("kind"))]));
});

trashRoutes.put("/trash/:kind/:id", async (context) => {
  const kind = kindOf(context.req.param("kind"));
  const rules = trashKinds[kind];
  await moveToTrash(context.env, context.var.db, context.var.member, rules, context.req.param("id"), new Date());
  await announceTrashChange(context.env, context.var.member.workspace.id, kind);
  return context.body(null, 204);
});

trashRoutes.post("/trash/:kind/restore-all", async (context) => {
  const kind = kindOf(context.req.param("kind"));
  const rules = trashKinds[kind];
  await restoreAllFromTrash(context.env, context.var.db, context.var.member, rules, new Date());
  await announceTrashChange(context.env, context.var.member.workspace.id, kind);
  return context.body(null, 204);
});

trashRoutes.post("/trash/:kind/:id/restore", async (context) => {
  const kind = kindOf(context.req.param("kind"));
  const rules = trashKinds[kind];
  await restoreFromTrash(context.env, context.var.db, context.var.member, rules, context.req.param("id"), new Date());
  await announceTrashChange(context.env, context.var.member.workspace.id, kind);
  return context.body(null, 204);
});

trashRoutes.delete("/trash/:kind/:id", async (context) => {
  const kind = kindOf(context.req.param("kind"));
  const rules = trashKinds[kind];
  await deleteForever(context.env, context.var.db, context.var.member, rules, context.req.param("id"));
  await announceTrashChange(context.env, context.var.member.workspace.id, kind);
  return context.body(null, 204);
});
