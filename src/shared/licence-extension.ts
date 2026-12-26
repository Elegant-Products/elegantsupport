/**
 * How far a licence can be extended in one go: later than it lasts now, and at most a
 * year, so a mistyped date can't give away ten. The dashboard offers these dates and the
 * Worker checks them again.
 */

/** What an extension is counted from: the licence's expiry date, or now once that has passed. */
export function extensionStart(expiresAt: string, now: Date): Date {
  const expiry = new Date(expiresAt);
  if (expiry.getTime() > now.getTime()) {
    return expiry;
  }
  return now;
}

const DAY = 24 * 60 * 60 * 1000;

/** One year after the start. */
export function latestExtension(start: Date): Date {
  const latest = new Date(start);
  latest.setUTCFullYear(latest.getUTCFullYear() + 1);
  return latest;
}

/** Allows a day past the year, since the agent's clock and time zone aren't the server's. */
export function isAllowedExtension(newExpiry: Date, start: Date): boolean {
  return newExpiry.getTime() > start.getTime() && newExpiry.getTime() <= latestExtension(start).getTime() + DAY;
}
