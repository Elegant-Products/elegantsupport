import { eq } from "drizzle-orm";
import type { Id } from "../../shared/types";
import type { Db } from "../db/client";
import { workspaces } from "../db/schema";
import type { StoredAiSettings } from "../domain/ai-settings";
import { getAiModelSource } from "../extensions";
import { RequestError } from "../lib/errors";
import { AiError } from "./errors";
import { recordAiUsage, type AiFeature } from "./usage";

/**
 * The one way the AI teammate's features call a model: find the workspace's model
 * (extensions.ts → getAiModelSource), run the task, log its tokens, and hand back
 * the text only when the model finished it.
 */

export interface AiTask {
  feature: AiFeature;
  instructions: string;
  prompt: string;
  maxOutputTokens: number;
  timeoutMs: number;
}

export async function runAiTask(env: Env, db: Db, workspaceId: Id, settings: StoredAiSettings, task: AiTask, now: Date): Promise<string> {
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
