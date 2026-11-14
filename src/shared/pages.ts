/**
 * Long lists, like the inbox and the customers, come a page at a time. The
 * Worker, the mock and the dashboard share this shape, so a list is paged the
 * same way everywhere.
 */

/** How many items one page of the dashboard's lists holds. */
export const LIST_PAGE_SIZE = 50;

/** Which part of a list to read: `limit` items after the first `offset`. */
export interface PageRequest {
  offset: number;
  limit: number;
}

/** One page of a list, and how many items the whole list has. */
export interface ListPage<Item> {
  items: Item[];
  total: number;
}

/** The page the dashboard asks for, starting at `offset`. */
export function dashboardPage(offset: number): PageRequest {
  return { offset, limit: LIST_PAGE_SIZE };
}

/** The same page of a list held in memory, as the mock serves it. */
export function pageOf<Item>(items: Item[], page: PageRequest): ListPage<Item> {
  return { items: items.slice(page.offset, page.offset + page.limit), total: items.length };
}
