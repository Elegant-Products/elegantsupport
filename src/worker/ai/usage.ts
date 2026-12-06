import type { Id } from "../../shared/types";
import type { Db } from "../db/client";
import { aiUsage } from "../db/schema";
import { newId } from "../lib/ids";
import { isoTime } from "../lib/time";
import type { AiCompletion, AiModel } from "./model";

/** Which feature called the model: the composer's draft, the widget's answer, or the reply to a new conversation. */
export type AiFeature = (typeof aiUsage.$inferInsert)["feature"];

/** Logs one call's tokens, whatever came of the answer: the provider bills them either way. */
export async function recordAiUsage(db: Db, workspaceId: Id, feature: AiFeature, model: AiModel, completion: AiCompletion, now: Date): Promise<void> {
  await db.insert(aiUsage).values({
    id: newId("aiu"),
    workspaceId,
    feature,
    provider: model.provider,
    model: model.model,
    inputTokens: completion.inputTokens,
    outputTokens: completion.outputTokens,
    finished: completion.finished,
    createdAt: isoTime(now),
  });
}
