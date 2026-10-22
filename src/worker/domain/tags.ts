import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { Tag, TagColor } from "../../shared/types";
import type { Db } from "../db/client";
import { tags } from "../db/schema";
import type { SignedInMember } from "../env";
import { newId } from "../lib/ids";
import { checkNameIsFree } from "./names";

/** Tags for tickets. They go to Trash through the Trash calls (trash-kinds.ts). */

type TagRow = typeof tags.$inferSelect;

export function toTag(row: TagRow): Tag {
  return { id: row.id, name: row.name, color: row.color, trashedAt: row.trashedAt };
}

/** The workspace's tags, not in Trash, in the order they were made. */
export async function listTags(db: Db, member: SignedInMember): Promise<Tag[]> {
  const rows = await db
    .select()
    .from(tags)
    .where(and(eq(tags.workspaceId, member.workspace.id), isNull(tags.trashedAt)))
    .orderBy(asc(sql`${tags}.rowid`));
  const list: Tag[] = [];
  for (const row of rows) {
    list.push(toTag(row));
  }
  return list;
}

export async function createTag(db: Db, member: SignedInMember, input: { name: string; color: TagColor }): Promise<Tag> {
  const workspaceId = member.workspace.id;
  const name = input.name.trim();
  const existing = await db.select().from(tags).where(eq(tags.workspaceId, workspaceId));
  checkNameIsFree(existing, name, undefined, "tag");
  const [row] = await db
    .insert(tags)
    .values({ id: newId("tg"), workspaceId, name, color: input.color, trashedAt: null })
    .returning();
  return toTag(row);
}
