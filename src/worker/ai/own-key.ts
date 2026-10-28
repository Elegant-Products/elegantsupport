import type { Id } from "../../shared/types";
import { apiKeyContext, type StoredAiSettings } from "../domain/ai-settings";
import { RequestError } from "../lib/errors";
import { decryptSecret } from "../lib/secret-box";
import { AiError } from "./errors";
import type { AiModel } from "./model";
import { anthropicModel } from "./provider-anthropic";
import { openAiModel } from "./provider-openai";

/**
 * The open app's models: the workspace's own provider and key from Settings → AI
 * teammate. The key is decrypted for each call and goes nowhere but the provider.
 */

async function readApiKey(env: Env, workspaceId: Id, encryptedApiKey: string): Promise<string> {
  try {
    return await decryptSecret(env.SETTINGS_ENCRYPTION_KEY, encryptedApiKey, apiKeyContext(workspaceId));
  } catch (error) {
    // The server can't keep secrets at all (no SETTINGS_ENCRYPTION_KEY): secret-box says so.
    if (error instanceof RequestError) {
      throw error;
    }
    // SETTINGS_ENCRYPTION_KEY changed since the key was saved, so it has to be entered again.
    console.error("Elegant Support couldn't decrypt a workspace's AI key; it needs to be entered again", { workspaceId });
    throw new AiError("noKey");
  }
}

export async function ownKeyModel(env: Env, workspaceId: Id, settings: StoredAiSettings): Promise<AiModel> {
  if (settings.encryptedApiKey === null) {
    throw new AiError("noKey");
  }
  const apiKey = await readApiKey(env, workspaceId, settings.encryptedApiKey);
  if (settings.provider === "openai") {
    return openAiModel(apiKey, settings.model);
  }
  return anthropicModel(apiKey, settings.model);
}
