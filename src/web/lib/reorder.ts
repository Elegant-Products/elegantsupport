import type { Id } from "../../shared/types";

/** The ids in their order with one moved: `offset` -1 moves the item at `index` up, 1 down. */
export function movedIds(items: Array<{ id: Id }>, index: number, offset: -1 | 1): Id[] {
  const ids = items.map((item) => item.id);
  const [moving] = ids.splice(index, 1);
  ids.splice(index + offset, 0, moving);
  return ids;
}

/** The items in the order of the ids, for showing a new order before it's saved. */
export function inIdOrder<Item extends { id: Id }>(items: Item[], ids: Id[]): Item[] {
  const ordered: Item[] = [];
  for (const id of ids) {
    const item = items.find((candidate) => candidate.id === id);
    if (item) {
      ordered.push(item);
    }
  }
  return ordered;
}
