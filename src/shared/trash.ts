/**
 * Trash: everything that can be deleted goes here first. It can be restored
 * for TRASH_RETENTION_DAYS days after it was trashed, then it is deleted for
 * good automatically. Deleting it from Trash by hand is the only way to
 * delete something straight away. The web app and (later) the Worker both use this.
 */

export const TRASH_RETENTION_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days left before a record trashed at `trashedAt` is deleted for good, rounded up. 0 once that time has passed. */
export function daysLeftInTrash(trashedAt: string, now: number): number {
  const deletesAt = Date.parse(trashedAt) + TRASH_RETENTION_DAYS * DAY_MS;
  const msLeft = deletesAt - now;
  if (msLeft <= 0) {
    return 0;
  }
  return Math.ceil(msLeft / DAY_MS);
}
