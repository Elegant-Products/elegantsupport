import { and, eq } from "drizzle-orm";
import type { Id } from "../../shared/types";
import type { Db, Statement } from "../db/client";
import { tickets } from "../db/schema";
import type { Actor } from "./ticket-effects";
import { addEvent } from "./thread";

/** The live side of a chat ticket. */

/** Ends a waiting or active chat: the customer goes offline and sees "Chat ended" in the thread. Later replies go by email. */
export function endChat(db: Db, workspaceId: Id, actor: Actor, ticketId: Id, now: Date): Statement[] {
  const markEnded = db
    .update(tickets)
    .set({ chatStatus: "ended", chatWaitingSince: null, chatCustomerOnline: false, chatCustomerTyping: false })
    .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId)));
  const event = addEvent(db, workspaceId, { ticketId, event: "ended", authorId: actor.id, authorName: actor.name }, now);
  return [markEnded, ...event];
}
