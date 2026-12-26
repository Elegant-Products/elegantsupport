import type { Id } from "../../shared/types";

/** Ticks or unticks one id in a group of checkboxes. A newly ticked id goes last. */
export function toggleId(ids: Id[], id: Id, include: boolean): Id[] {
  const next: Id[] = [];
  for (const existing of ids) {
    if (existing !== id) {
      next.push(existing);
    }
  }
  if (include) {
    next.push(id);
  }
  return next;
}
