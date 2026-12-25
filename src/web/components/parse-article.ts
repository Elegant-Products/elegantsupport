import { MarkdownManager } from "@tiptap/markdown";
import type { JSONContent } from "@tiptap/react";
import { articleExtensions } from "./rich-text-extensions";

/**
 * Reads an article's Markdown with the editor's own extensions, so readers see exactly
 * what the author wrote. The Worker uses it for the help centre and for widget.js, which
 * is too small to carry the parser; the dashboard's widget preview uses it directly.
 */

let markdownManager: MarkdownManager | null = null;

/** Made on first use: a Worker can't do this work at module scope. */
function manager(): MarkdownManager {
  if (!markdownManager) {
    markdownManager = new MarkdownManager({ extensions: articleExtensions() });
  }
  return markdownManager;
}

export function parseArticleMarkdown(markdown: string): JSONContent {
  return manager().parse(markdown);
}
