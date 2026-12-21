import type { KbCategoryIcon } from "./types";

/** Knowledge base limits the editors and the Worker share. */

/** An article title's longest length, in characters. */
export const ARTICLE_TITLE_MAX_LENGTH = 120;

/** A category name's longest length, in characters. */
export const CATEGORY_NAME_MAX_LENGTH = 60;

/** A category description's longest length, in characters. It shows on the category's card on the help centre. */
export const CATEGORY_DESCRIPTION_MAX_LENGTH = 200;

/** Every icon a category can show on the help centre, in the order the picker lists them. */
export const KB_CATEGORY_ICONS: KbCategoryIcon[] = ["book", "rocket", "key", "form", "cart", "plug", "flask"];
