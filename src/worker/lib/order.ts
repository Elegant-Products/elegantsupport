import type { Id } from "../../shared/types";

/** True when `ids` names each record exactly once: a reorder request that matches the list as it is now. */
export function sameIds(ids: Id[], records: Array<{ id: Id }>): boolean {
  const asked = new Set(ids);
  if (asked.size !== ids.length || ids.length !== records.length) {
    return false;
  }
  for (const record of records) {
    if (!asked.has(record.id)) {
      return false;
    }
  }
  return true;
}
