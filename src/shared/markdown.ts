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

export function stripMarkdown(markdown: string): string {
  // Images first: an image is a link with "!" in front, so the link rule would leave its alt text.
  const withoutImages = markdown.replace(IMAGE, "");
  const linksAsText = withoutImages.replace(LINK, "$1");
  return linksAsText.replace(FORMATTING, "");
}
