import type { Id } from "../../shared/types";
import { runTogether, type Db } from "../db/client";
import { aiUsage } from "../db/schema";
import { getAiModelSource } from "../extensions";
import { newId } from "../lib/ids";
import { isoTime } from "../lib/time";
import type { AiCompletion, AiModel } from "./model";

/** Which feature called the model: the composer's draft, the widget's answer, or the reply to a new conversation. */
export type AiFeature = (typeof aiUsage.$inferInsert)["feature"];

/** One logged call to the model. */
export type AiUsageRow = typeof aiUsage.$inferSelect;

/**
 * Logs one call's tokens, whatever came of the answer: the provider bills them either way.
 * The host's own writes for the call (extensions.ts → usageStatements) land in the same batch.
 */
export async function recordAiUsage(db: Db, workspaceId: Id, feature: AiFeature, model: AiModel, completion: AiCompletion, now: Date): Promise<void> {
  const usage: AiUsageRow = {
    id: newId("aiu"),
    workspaceId,
    feature,
    provider: model.provider,
    model: model.model,
    inputTokens: completion.inputTokens,
    outputTokens: completion.outputTokens,
    finished: completion.finished,
    createdAt: isoTime(now),
  };
  const hostStatements = getAiModelSource().usageStatements(db, usage);
  await runTogether(db, [db.insert(aiUsage).values(usage), ...hostStatements]);
}
