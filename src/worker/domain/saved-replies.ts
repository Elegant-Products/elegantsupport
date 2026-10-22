import { and, asc, eq, isNull } from "drizzle-orm";
import type { Id, SavedReply } from "../../shared/types";
import type { Db } from "../db/client";
import { savedReplies } from "../db/schema";
import type { SignedInMember } from "../env";
import { notFound } from "../lib/errors";
import { newId } from "../lib/ids";
import { isoTime } from "../lib/time";

/** Saved replies the whole team shares. They go to Trash through the Trash calls (trash-kinds.ts). */

type SavedReplyRow = typeof savedReplies.$inferSelect;

export interface SavedReplyInput {
  id?: Id;
  name: string;
  body: string;
}

export function toSavedReply(row: SavedReplyRow): SavedReply {
  return { id: row.id, name: row.name, body: row.body, usageCount: row.usageCount, trashedAt: row.trashedAt };
}

/** The workspace's saved replies, not in Trash, oldest first. */
export async function listSavedReplies(db: Db, member: SignedInMember): Promise<SavedReply[]> {
  const rows = await db
    .select()
    .from(savedReplies)
    .where(and(eq(savedReplies.workspaceId, member.workspace.id), isNull(savedReplies.trashedAt)))
    .orderBy(asc(savedReplies.createdAt));
  const list: SavedReply[] = [];
  for (const row of rows) {
    list.push(toSavedReply(row));
  }
  return list;
}

async function updateSavedReply(db: Db, workspaceId: Id, id: Id, name: string, body: string): Promise<SavedReply> {
  const [row] = await db
    .update(savedReplies)
    .set({ name, body })
    .where(and(eq(savedReplies.workspaceId, workspaceId), eq(savedReplies.id, id), isNull(savedReplies.trashedAt)))
    .returning();
  if (!row) {
    throw notFound("saved reply");
  }
  return toSavedReply(row);
}

/** Creates a saved reply, or changes its name and text when `id` is given. */
export async function saveSavedReply(db: Db, member: SignedInMember, input: SavedReplyInput, now: Date): Promise<SavedReply> {
  const workspaceId = member.workspace.id;
  const name = input.name.trim();
  if (input.id) {
    return updateSavedReply(db, workspaceId, input.id, name, input.body);
  }
  const [row] = await db
    .insert(savedReplies)
    .values({ id: newId("sr"), workspaceId, name, body: input.body, usageCount: 0, createdAt: isoTime(now), trashedAt: null })
    .returning();
  return toSavedReply(row);
}
