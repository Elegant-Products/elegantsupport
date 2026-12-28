import { DEFAULT_AI_MODELS, DEFAULT_AI_DAILY_CALL_LIMIT } from "../../shared/ai";
import type { AiSettings, AiSettingsInput, Id } from "../../shared/types";
import type { Db } from "../db/client";
import { getAiModelSource } from "../extensions";
import { RequestError } from "../lib/errors";
import { encryptSecret } from "../lib/secret-box";
import { readSettingsDocument, writeSettingsDocument } from "./workspace-settings";

/**
 * Settings → AI teammate, with the workspace's own provider API key. The key
 * is stored encrypted (lib/secret-box.ts) next to the settings and never comes
 * back from the API: agents only ever see its last four characters.
 */

/** What the workspace_settings row holds: the settings and the encrypted key, or null when there is none. */
export interface StoredAiSettings extends Omit<AiSettings, "hostProvidesModel"> {
  encryptedApiKey: string | null;
}

const KEY_HINT_LENGTH = 4;

/** A workspace that never saved these settings: off, with no key, drafting only, on Anthropic's default model. */
function defaultSettings(): StoredAiSettings {
  return {
    enabled: false,
    provider: "anthropic",
    keyHint: null,
    model: DEFAULT_AI_MODELS.anthropic,
    mode: "draft_only",
    useKnowledgeBase: true,
    handoffMessage: "",
    dailyCallLimit: DEFAULT_AI_DAILY_CALL_LIMIT,
    encryptedApiKey: null,
  };
}

/** What the encrypted key is bound to, so it can't be moved to another workspace. The AI module decrypts with the same. */
export function apiKeyContext(workspaceId: Id): string {
  return `${workspaceId}:ai`;
}

export async function readAiSettings(db: Db, workspaceId: Id): Promise<StoredAiSettings> {
  const saved = await readSettingsDocument<StoredAiSettings>(db, workspaceId, "ai");
  // Settings saved before a field existed read that field's default.
  return { ...defaultSettings(), ...saved };
}

/** The settings as agents see them: everything but the key itself, and whether this server has a model of its own. */
function withoutKey(env: Env, stored: StoredAiSettings): AiSettings {
  return {
    enabled: stored.enabled,
    provider: stored.provider,
    keyHint: stored.keyHint,
    model: stored.model,
    mode: stored.mode,
    useKnowledgeBase: stored.useKnowledgeBase,
    handoffMessage: stored.handoffMessage,
    dailyCallLimit: stored.dailyCallLimit,
    hostProvidesModel: getAiModelSource().hostProvidesModel(env),
  };
}

export async function getAiSettings(env: Env, db: Db, workspaceId: Id): Promise<AiSettings> {
  return withoutKey(env, await readAiSettings(db, workspaceId));
}

interface SavedKey {
  encryptedApiKey: string | null;
  keyHint: string | null;
}

const NO_KEY: SavedKey = { encryptedApiKey: null, keyHint: null };

/**
 * Removing the key drops it. A new key replaces the old one. A key only works for its own
 * provider, so switching providers without a new key drops it.
 */
async function keyToStore(encryptionKey: string, workspaceId: Id, current: StoredAiSettings, input: AiSettingsInput): Promise<SavedKey> {
  if (input.removeApiKey) {
    return NO_KEY;
  }
  if (input.apiKey) {
    const encryptedApiKey = await encryptSecret(encryptionKey, input.apiKey, apiKeyContext(workspaceId));
    return { encryptedApiKey, keyHint: input.apiKey.slice(-KEY_HINT_LENGTH) };
  }
  if (input.provider !== current.provider) {
    return NO_KEY;
  }
  return { encryptedApiKey: current.encryptedApiKey, keyHint: current.keyHint };
}

/**
 * The settings screen asks for these before it saves; the server holds the same line. A
 * host with a model of its own (extensions.ts → hostProvidesModel) needs no key.
 */
function checkComplete(env: Env, input: AiSettingsInput, key: SavedKey): void {
  const needsKey = !getAiModelSource().hostProvidesModel(env);
  if (input.enabled && needsKey && key.keyHint === null) {
    throw new RequestError(422, "Enter an API key to turn on the AI teammate.");
  }
  if (input.mode === "resolve_simple" && input.handoffMessage === "") {
    throw new RequestError(422, "Enter a handoff message.");
  }
}

/** Saves the fields given; the rest, the key included, stay as saved now. */
export async function saveAiSettings(env: Env, db: Db, workspaceId: Id, changes: Partial<AiSettingsInput>, now: Date): Promise<AiSettings> {
  const current = await readAiSettings(db, workspaceId);
  const input: AiSettingsInput = { ...current, removeApiKey: false, ...changes };
  const key = await keyToStore(env.SETTINGS_ENCRYPTION_KEY, workspaceId, current, input);
  checkComplete(env, input, key);
  const stored: StoredAiSettings = {
    enabled: input.enabled,
    provider: input.provider,
    keyHint: key.keyHint,
    model: input.model,
    mode: input.mode,
    useKnowledgeBase: input.useKnowledgeBase,
    handoffMessage: input.handoffMessage,
    dailyCallLimit: input.dailyCallLimit,
    encryptedApiKey: key.encryptedApiKey,
  };
  await writeSettingsDocument(db, workspaceId, "ai", stored, now);
  return withoutKey(env, stored);
}
