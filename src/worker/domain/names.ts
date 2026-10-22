import { findNameClash, type NamedRecord } from "../../shared/names";
import { RequestError } from "../lib/errors";

/**
 * Teams, roles and tags need unique names within a workspace, Trash included
 * (shared/names.ts). The wording matches the mock's.
 */
export function checkNameIsFree(records: NamedRecord[], name: string, ownId: string | undefined, noun: string): void {
  const clash = findNameClash(records, name, ownId);
  if (clash === null) {
    return;
  }
  if (clash.trashedAt !== null) {
    throw new RequestError(409, `A ${noun} called ${clash.name} is in Trash. Restore it from Trash instead.`);
  }
  throw new RequestError(409, `You already have a ${noun} called ${name}. Choose another name.`);
}
