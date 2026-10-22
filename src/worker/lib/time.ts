/** Every time the database stores is an ISO 8601 string in UTC, so times sort as text. */

const MINUTE_MS = 60_000;

export function isoTime(date: Date): string {
  return date.toISOString();
}

export function minutesFrom(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * MINUTE_MS);
}
