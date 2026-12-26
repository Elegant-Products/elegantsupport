/**
 * Article text without the Markdown plain text can't show: images are dropped, links keep only
 * their text, and the symbols for bold, code and headings go. The widget preview's answers and the help
 * centre's excerpts use it; web and Worker share it.
 */

/** ![alt](address): a picture, which plain text can't show. */
const IMAGE = /!\[[^\]]*\]\([^)]*\)/g;
/** [text](address): only the text stays. */
const LINK = /\[([^\]]+)\]\([^)]*\)/g;
/** **bold**, `code` and "# " heading marks. */
const FORMATTING = /\*\*|`|#+ /g;

/** The |---|---| row under a table's headings. */
const TABLE_RULE = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)+\|?[ \t]*$/gm;
/** A table's row, which starts with "|". */
const TABLE_ROW = /^[ \t]*\|.*$/gm;
/** The "|" between two cells; one written \| is part of the text. */
const CELL_BORDER = /(?<!\\)\|/g;

/** Tables as their words only: the rule goes and each cell is followed by a space. */
export function tablesAsText(markdown: string): string {
  const withoutRules = markdown.replace(TABLE_RULE, "");
  return withoutRules.replace(TABLE_ROW, (row) => row.replace(CELL_BORDER, " ").replaceAll("\\|", "|"));
}

export function stripMarkdown(markdown: string): string {
  // Images first: an image is a link with "!" in front, so the link rule would leave its alt text.
  const withoutImages = tablesAsText(markdown).replace(IMAGE, "");
  const linksAsText = withoutImages.replace(LINK, "$1");
  return linksAsText.replace(FORMATTING, "");
}
