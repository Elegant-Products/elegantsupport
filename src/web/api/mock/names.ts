import { ApiError } from "../client";

interface NamedRecord {
  id: string;
  name: string;
  trashedAt: string | null;
}

/**
 * Teams, roles and tags need unique names, and a record in Trash still holds
 * its name: restoring it must never create a second "Billing". So a clash with
 * a trashed record says so and points to Trash instead of asking for another name.
 */
export function checkNameIsFree(records: NamedRecord[], name: string, ownId: string | undefined, noun: string): void {
  const lowerName = name.toLowerCase();
  for (const record of records) {
    const sameName = record.name.toLowerCase() === lowerName;
    if (!sameName || record.id === ownId) {
      continue;
    }
    if (record.trashedAt) {
      throw new ApiError(`A ${noun} called ${record.name} is in Trash. Restore it from Trash instead.`, 409);
    }
    throw new ApiError(`You already have a ${noun} called ${name}. Choose another name.`, 409);
  }
}
