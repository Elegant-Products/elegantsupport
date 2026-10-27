import type { Db } from "../db/client";
import type { SignedInMember } from "../env";
import { getMemberGuards, type GuardedRequest } from "../extensions";

/** HTTP methods that only read. Every other method may change something. */
const READ_METHODS = ["GET", "HEAD", "OPTIONS"];

export function isWriteMethod(method: string): boolean {
  return !READ_METHODS.includes(method.toUpperCase());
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
