import { RequestError } from "../lib/errors";

/** A record that needs a unique name in its workspace, like a tag, team or role. */
export interface NamedRecord {
  id: string;
  name: string;
  trashedAt: string | null;
}

/**
 * Teams, roles and tags need unique names, ignoring case, and a record in Trash still
 * holds its name: restoring it must never create a second "Billing". So a clash with a
 * trashed record says so and points to Trash instead of asking for another name.
 * `records` is every record of the kind in the workspace, Trash included.
 */
export function checkNameIsFree(records: NamedRecord[], name: string, ownId: string | undefined, noun: string): void {
  const lowerName = name.toLowerCase();
  for (const record of records) {
    const sameName = record.name.toLowerCase() === lowerName;
    if (!sameName || record.id === ownId) {
      continue;
    }
    if (record.trashedAt !== null) {
      throw new RequestError(409, `A ${noun} called ${record.name} is in Trash. Restore it from Trash instead.`);
    }
    throw new RequestError(409, `You already have a ${noun} called ${name}. Choose another name.`);
  }
}
