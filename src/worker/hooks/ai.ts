import type { Id } from "../../shared/types";
import { queueFirstAnswer } from "../ai/first-answer";
import type { Db } from "../db/client";

/**
 * The AI teammate, called by other areas. Owned by the AI area (src/worker/ai/);
 * everyone else only calls it.
 */

/**
 * A customer started a conversation: while the AI teammate may reply on its own
 * (resolve_simple), queues the job that answers or hands it off (ai/first-answer.ts).
 * Never inline, so the customer's email or form never waits on a provider. A failure
 * is logged and never fails the new conversation.
 */
export async function answerNewConversation(_env: Env, db: Db, workspaceId: Id, ticketId: Id): Promise<void> {
  try {
    await queueFirstAnswer(db, workspaceId, ticketId, new Date());
  } catch (error) {
    console.error("Elegant Support couldn't queue the AI teammate's answer", { workspaceId, ticketId, error });
  }
}
