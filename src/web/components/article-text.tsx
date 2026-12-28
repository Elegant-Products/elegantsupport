import { useEffect } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { Markdown } from "@tiptap/markdown";
import { articleExtensions } from "./rich-text-extensions";

/** An article's Markdown to read, not edit. It uses the editor's own extensions, so it looks as it did in the editor. */
export function ArticleText({ markdown }: { markdown: string }) {
  const editor = useEditor({
    extensions: [...articleExtensions(), Markdown],
    content: markdown,
    contentType: "markdown",
    editable: false,
    editorProps: { attributes: { class: "es-prose" } },
  });

  // Follow a change made elsewhere, like the editor does.
  useEffect(() => {
    if (editor && editor.getMarkdown() !== markdown) {
      editor.commands.setContent(markdown, { contentType: "markdown", emitUpdate: false });
    }
  }, [editor, markdown]);

  return <EditorContent editor={editor} />;
}
