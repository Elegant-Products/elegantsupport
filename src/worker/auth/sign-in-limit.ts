import { eq, sql } from "drizzle-orm";
import type { Id } from "../../shared/types";
import type { Db } from "../db/client";
import { signInFailures } from "../db/schema";
import { newId } from "../lib/ids";
import { isoTime, minutesFrom } from "../lib/time";

/**
 * Stops password guessing. Over the last 15 minutes: 5 wrong passwords for one email
 * stop guessing at one account, and 20 from one IP address stop one machine trying a
 * password against many accounts. A correct password clears the email's failures.
 *
 * A try is counted before its password is checked, in one statement that adds it only
 * while the email and the address are under their limits. D1 runs a database's writes
 * one at a time, so tries sent all at once can't each see room under the limit and
 * slip past it. A try whose password turns out right is forgotten.
 */

export const SIGN_IN_WINDOW_MINUTES = 15;
const FAILURES_ALLOWED_PER_EMAIL = 5;
const FAILURES_ALLOWED_PER_ADDRESS = 20;

function triesSince(column: typeof signInFailures.email | typeof signInFailures.ipAddress, value: string, since: string) {
  return sql`(SELECT count(*) FROM ${signInFailures} WHERE ${column} = ${value} AND ${signInFailures.createdAt} > ${since})`;
}

/**
 * Counts one password try, unless the limit is already reached. Returns the try's id,
 * for forgetSignInTry when the password is right, or null when the limit is reached:
 * then the password must not be checked at all.
 */
export async function countSignInTry(db: Db, email: string, ipAddress: string | null, now: Date): Promise<Id | null> {
  const since = isoTime(minutesFrom(now, -SIGN_IN_WINDOW_MINUTES));
  let underLimits = sql`${triesSince(signInFailures.email, email, since)} < ${FAILURES_ALLOWED_PER_EMAIL}`;
  if (ipAddress !== null) {
    underLimits = sql`${underLimits} AND ${triesSince(signInFailures.ipAddress, ipAddress, since)} < ${FAILURES_ALLOWED_PER_ADDRESS}`;
  }
  const tryId = newId("sif");
  const result = await db.run(sql`
    INSERT INTO ${signInFailures} (id, email, ip_address, created_at)
    SELECT ${tryId}, ${email}, ${ipAddress}, ${isoTime(now)}
    WHERE ${underLimits}`);
  if (result.meta.changes === 0) {
    return null;
  }
  return tryId;
}

/** The password was right: its try doesn't count against the email or the address. */
export async function forgetSignInTry(db: Db, tryId: Id): Promise<void> {
  await db.delete(signInFailures).where(eq(signInFailures.id, tryId));
}

export async function clearSignInFailures(db: Db, email: string): Promise<void> {
  await db.delete(signInFailures).where(eq(signInFailures.email, email));
}
