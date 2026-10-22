import { and, asc, eq } from "drizzle-orm";
import type { ApiKey, Id } from "../../shared/types";
import { bytesToHex, hashToken } from "../auth/tokens";
import type { Db } from "../db/client";
import { apiKeys } from "../db/schema";
import type { SignedInMember } from "../env";
import { notFound, RequestError } from "../lib/errors";
import { newId } from "../lib/ids";
import { isoTime } from "../lib/time";

/**
 * API keys for the public REST API (auth/api-key-auth.ts). A key is "es_live_" and 32
 * random hex characters. It is shown once, when created; D1 keeps its SHA-256 and its
 * first 12 characters, which the list shows so people can tell keys apart.
 */

/** Every key starts with this, so /mcp can tell a key from an OAuth token. */
export const API_KEY_START = "es_live_";
const PREFIX_LENGTH = 12;
const MAX_NAME_LENGTH = 80;

type ApiKeyRow = typeof apiKeys.$inferSelect;

function toApiKey(row: ApiKeyRow): ApiKey {
  return { id: row.id, name: row.name, prefix: row.prefix, createdAt: row.createdAt, lastUsedAt: row.lastUsedAt };
}

export async function listApiKeys(db: Db, workspaceId: Id): Promise<ApiKey[]> {
  const rows = await db.select().from(apiKeys).where(eq(apiKeys.workspaceId, workspaceId)).orderBy(asc(apiKeys.createdAt));
  return rows.map(toApiKey);
}

/** A new key that acts as the agent who creates it. The full key comes back once. */
export async function createApiKey(db: Db, member: SignedInMember, name: string, now: Date): Promise<{ apiKey: ApiKey; secret: string }> {
  const trimmed = name.trim();
  if (trimmed === "") {
    throw new RequestError(422, "Enter a name for the key.");
  }
  if (trimmed.length > MAX_NAME_LENGTH) {
    throw new RequestError(422, `Keep the name to ${MAX_NAME_LENGTH} characters.`);
  }
  const secret = `${API_KEY_START}${bytesToHex(crypto.getRandomValues(new Uint8Array(16)))}`;
  const [row] = await db
    .insert(apiKeys)
    .values({
      id: newId("key"),
      workspaceId: member.workspace.id,
      agentId: member.agent.id,
      name: trimmed,
      prefix: secret.slice(0, PREFIX_LENGTH),
      secretHash: await hashToken(secret),
      createdAt: isoTime(now),
      lastUsedAt: null,
    })
    .returning();
  return { apiKey: toApiKey(row), secret };
}

/** Anything using the key stops working straight away. */
export async function revokeApiKey(db: Db, workspaceId: Id, apiKeyId: Id): Promise<void> {
  const deleted = await db
    .delete(apiKeys)
    .where(and(eq(apiKeys.workspaceId, workspaceId), eq(apiKeys.id, apiKeyId)))
    .returning({ id: apiKeys.id });
  if (deleted.length === 0) {
    throw notFound("API key");
  }
}
