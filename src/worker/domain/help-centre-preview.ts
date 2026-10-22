import { and, eq, gt, lte } from "drizzle-orm";
import { PREVIEW_PARAM } from "../../shared/help-centre";
import type { HelpCentrePreview, Id } from "../../shared/types";
import { hashToken, randomToken } from "../auth/tokens";
import type { Db } from "../db/client";
import { helpCentrePreviews } from "../db/schema";
import { isoTime, minutesFrom } from "../lib/time";

/**
 * Previewing a help centre that's off. Settings → Help centre → Preview asks for a link:
 * the help centre's address with a random token, which works for ten minutes, on any
 * host that serves this workspace's help centre (the install's /help, or a host's
 * subdomain or custom domain), so it needs no dashboard cookie. Opening it sets a
 * preview cookie on that host and drops the token from the address
 * (help-centre/preview-cookie.ts). Only the token's SHA-256 is stored, as for sessions:
 * 256 random bits can't be guessed, so no secret is needed.
 */

const PREVIEW_MINUTES = 10;

/** A new preview link for the workspace's help centre at `address`. */
export async function createHelpCentrePreview(db: Db, workspaceId: Id, address: string, now: Date): Promise<HelpCentrePreview> {
  const token = randomToken();
  await db.insert(helpCentrePreviews).values({
    tokenHash: await hashToken(token),
    workspaceId,
    createdAt: isoTime(now),
    expiresAt: isoTime(minutesFrom(now, PREVIEW_MINUTES)),
  });
  const url = new URL(address);
  url.searchParams.set(PREVIEW_PARAM, token);
  return { url: url.toString() };
}

/** When the workspace's preview token stops working; null when it has, or belongs to another workspace. */
export async function previewExpiry(db: Db, workspaceId: Id, token: string, now: Date): Promise<Date | null> {
  const row = await db.query.helpCentrePreviews.findFirst({
    columns: { expiresAt: true },
    where: and(
      eq(helpCentrePreviews.tokenHash, await hashToken(token)),
      eq(helpCentrePreviews.workspaceId, workspaceId),
      gt(helpCentrePreviews.expiresAt, isoTime(now)),
    ),
  });
  if (!row) {
    return null;
  }
  return new Date(row.expiresAt);
}

/** The hourly cron's clean-up. */
export async function deleteExpiredHelpCentrePreviews(db: Db, now: Date): Promise<void> {
  await db.delete(helpCentrePreviews).where(lte(helpCentrePreviews.expiresAt, isoTime(now)));
}
