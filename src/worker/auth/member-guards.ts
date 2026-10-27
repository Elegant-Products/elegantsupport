import type { Db } from "../db/client";
import type { SignedInMember } from "../env";
import { getMemberGuards, type GuardedRequest } from "../extensions";

/** HTTP methods that only read. Every other method may change something. */
const READ_METHODS = ["GET", "HEAD", "OPTIONS"];

/**
 * Requests sent with POST that change none of the workspace's records: starting a data
 * export only reads the workspace out. The guards see them as reads, so a workspace that
 * can't be changed (the cloud's read-only one) can still leave with its data.
 */
const READS_SENT_AS_POST = ["/api/exports"];

/** Whether an /api request may change something, as the member guards are told. */
export function isWriteRequest(method: string, path: string): boolean {
  const upperMethod = method.toUpperCase();
  if (upperMethod === "POST" && READS_SENT_AS_POST.includes(path)) {
    return false;
  }
  return !READ_METHODS.includes(upperMethod);
}

/**
 * Every guard a host registered (extensions.ts), in order. The first that throws refuses
 * the request. Called by requireMember for /api and by the MCP server before each tool call.
 */
export async function runMemberGuards(db: Db, member: SignedInMember, request: GuardedRequest): Promise<void> {
  for (const guard of getMemberGuards()) {
    await guard(db, member, request);
  }
}
