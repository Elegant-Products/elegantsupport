import { and, count, eq, gt } from "drizzle-orm";
import type { Db } from "../db/client";
import { signInFailures } from "../db/schema";
import { newId } from "../lib/ids";
import { isoTime, minutesFrom } from "../lib/time";

/**
 * Stops password guessing. Over the last 15 minutes: 5 wrong passwords for one email
 * stop guessing at one account, and 20 from one IP address stop one machine trying a
 * password against many accounts. A correct password clears the email's failures.
 */

export const SIGN_IN_WINDOW_MINUTES = 15;
const FAILURES_ALLOWED_PER_EMAIL = 5;
const FAILURES_ALLOWED_PER_ADDRESS = 20;

async function failuresSince(db: Db, column: typeof signInFailures.email | typeof signInFailures.ipAddress, value: string, since: string) {
  const rows = await db
    .select({ failures: count() })
    .from(signInFailures)
    .where(and(eq(column, value), gt(signInFailures.createdAt, since)));
  return rows[0].failures;
}

export async function signInLimitReached(db: Db, email: string, ipAddress: string | null, now: Date): Promise<boolean> {
  const since = isoTime(minutesFrom(now, -SIGN_IN_WINDOW_MINUTES));
  const failuresForEmail = await failuresSince(db, signInFailures.email, email, since);
  if (failuresForEmail >= FAILURES_ALLOWED_PER_EMAIL) {
    return true;
  }
  if (ipAddress === null) {
    return false;
  }
  const failuresForAddress = await failuresSince(db, signInFailures.ipAddress, ipAddress, since);
  return failuresForAddress >= FAILURES_ALLOWED_PER_ADDRESS;
}

export async function recordSignInFailure(db: Db, email: string, ipAddress: string | null, now: Date): Promise<void> {
  await db.insert(signInFailures).values({ id: newId("sif"), email, ipAddress, createdAt: isoTime(now) });
}

export async function clearSignInFailures(db: Db, email: string): Promise<void> {
  await db.delete(signInFailures).where(eq(signInFailures.email, email));
}
