/**
 * Article text without the Markdown symbols plain text can't show: bold,
 * code and headings. The widget's previews and the help centre's excerpts
 * use it; web and Worker share it.
 */
export function stripMarkdown(markdown: string): string {
  return markdown.replace(/\*\*|`|#+ /g, "");
}
