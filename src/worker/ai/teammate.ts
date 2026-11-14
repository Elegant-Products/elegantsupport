import { and, count, eq, gt } from "drizzle-orm";
import type { Id } from "../../shared/types";
import type { Db } from "../db/client";
import { aiUsage, workspaces } from "../db/schema";
import type { StoredAiSettings } from "../domain/ai-settings";
import { getAiModelSource } from "../extensions";
import { RequestError } from "../lib/errors";
import { isoTime } from "../lib/time";
import { AiError } from "./errors";
import { recordAiUsage, type AiFeature } from "./usage";

/**
 * The one way the AI teammate's features call a model: find the workspace's model
 * (extensions.ts → getAiModelSource), check the daily limit, run the task, log its
 * tokens, and hand back the text only when the model finished it.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Calls this workspace made to its model in the 24 hours before `now`, read from the usage log. */
async function callsInLastDay(db: Db, workspaceId: Id, now: Date): Promise<number> {
  const since = isoTime(new Date(now.getTime() - DAY_MS));
  const [row] = await db
    .select({ calls: count() })
    .from(aiUsage)
    .where(and(eq(aiUsage.workspaceId, workspaceId), gt(aiUsage.createdAt, since)));
  return row?.calls ?? 0;
}

export interface AiTask {
  feature: AiFeature;
  instructions: string;
  prompt: string;
  maxOutputTokens: number;
  timeoutMs: number;
}

export async function runAiTask(env: Env, db: Db, workspaceId: Id, settings: StoredAiSettings, task: AiTask, now: Date): Promise<string> {
  if ((await callsInLastDay(db, workspaceId, now)) >= settings.dailyCallLimit) {
    throw new AiError("dailyLimitReached");
  }
  const model = await getAiModelSource().modelFor(env, workspaceId, settings);
  const completion = await model.complete({
    instructions: task.instructions,
    prompt: task.prompt,
    maxOutputTokens: task.maxOutputTokens,
    timeoutMs: task.timeoutMs,
  });
  await recordAiUsage(db, workspaceId, task.feature, model, completion, now);
  if (!completion.finished || completion.text === "") {
    throw new AiError("unusableAnswer");
  }
  return completion.text;
}

/** The agent-facing features only work while the AI teammate is on. */
export function checkAiIsOn(settings: StoredAiSettings): void {
  if (!settings.enabled) {
    throw new RequestError(409, "The AI teammate is off. Turn it on in Settings → AI teammate.");
  }
}

/** The name the AI teammate speaks for. */
export async function findWorkspaceName(db: Db, workspaceId: Id): Promise<string> {
  const row = await db.query.workspaces.findFirst({ columns: { name: true }, where: eq(workspaces.id, workspaceId) });
  return row?.name ?? "";
}
