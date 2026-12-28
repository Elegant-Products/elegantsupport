import type { Id, KbCategoryIcon } from "./types";

/** Knowledge base rules the web app, the widget and the Worker share. */

/** An article title's longest length, in characters. */
export const ARTICLE_TITLE_MAX_LENGTH = 120;

/** A category name's longest length, in characters. */
export const CATEGORY_NAME_MAX_LENGTH = 60;

/** A category description's longest length, in characters. It shows on the category's card on the help centre. */
export const CATEGORY_DESCRIPTION_MAX_LENGTH = 200;

/** Every icon a category can show on the help centre, in the order the picker lists them. */
export const KB_CATEGORY_ICONS: KbCategoryIcon[] = ["book", "rocket", "key", "form", "cart", "plug", "flask"];

// ---------- Order ----------

interface PlacedArticle {
  id: Id;
  position: number;
}

/** Sorts one category's articles the way the help centre and the widget list them. The id settles two articles in the same place. */
export function inCategoryOrder(a: PlacedArticle, b: PlacedArticle): number {
  return a.position - b.position || a.id.localeCompare(b.id);
}

/** The place after every one of these: where a new category, or an article new to its category, goes. */
export function lastPlace(placed: Array<{ position: number }>): number {
  let last = -1;
  for (const { position } of placed) {
    last = Math.max(last, position);
  }
  return last + 1;
}
