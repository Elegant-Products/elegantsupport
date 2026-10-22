import { findNameClash, type NamedRecord } from "../../../shared/names";
import { ApiError } from "../client";

/**
 * Teams, roles and tags need unique names (shared/names.ts). A clash with a record in
 * Trash says so and points to Trash instead of asking for another name.
 */
export function checkNameIsFree(records: NamedRecord[], name: string, ownId: string | undefined, noun: string): void {
  const clash = findNameClash(records, name, ownId);
  if (clash === null) {
    return;
  }
  if (clash.trashedAt) {
    throw new ApiError(`A ${noun} called ${clash.name} is in Trash. Restore it from Trash instead.`, 409);
  }
  throw new ApiError(`You already have a ${noun} called ${name}. Choose another name.`, 409);
}
