import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { Markdown } from "@tiptap/markdown";
import { Placeholder } from "@tiptap/extensions";
import { useUploadImage } from "../api/queries";
import { errorMessage } from "../lib/validation";
import { cx } from "../lib/cx";
import { RequiredMark } from "./fields";
import { compactExtensions, articleExtensions } from "./rich-text-extensions";
import { Toolbar, type EditorVariable } from "./rich-text-toolbar";

/**
 * A rich-text editor that reads and writes Markdown, so stored articles stay
 * plain Markdown for the API, MCP and AI agents while people edit visually.
 * Markdown shortcuts work too: "## " for a heading, "- " for a list, **bold**.
 * Images can be added from the toolbar, pasted or dropped; they upload first.
 * `compact` is for short text like an email signature: a smaller box with
 * bold, italic, strikethrough and links only. `variables` adds an Insert
 * variable menu that puts a placeholder like {agent.name} at the cursor.
 */

interface RichTextEditorProps {
  label: string;
  /** Markdown. */
  value: string;
  onChange: (markdown: string) => void;
  onBlur?: () => void;
  /** Lands on the editable area, so focusField(id) puts the cursor in it. */
  id?: string;
  required?: boolean;
  error?: string | null;
  hint?: ReactNode;
  placeholder?: string;
  compact?: boolean;
  variables?: EditorVariable[];
}

export function RichTextEditor({
  label,
  value,
  onChange,
  onBlur,
  id,
  required = false,
  error,
  hint,
  placeholder,
  compact = false,
  variables = [],
}: RichTextEditorProps) {
  const { t } = useTranslation();
  const generatedId = useId();
  const editorId = id ?? generatedId;
  const labelId = `${editorId}-label`;
  const messageId = `${editorId}-message`;
  const uploadImage = useUploadImage();
  const [uploadError, setUploadError] = useState<string | null>(null);

  // The latest handlers, so the editor (created once) always calls the current ones.
  const handlers = useRef({ onChange, onBlur });
  handlers.current = { onChange, onBlur };

  function uploadAndInsert(editor: Editor, file: File) {
    setUploadError(null);
    uploadImage.mutate(file, {
      onSuccess: ({ url }) => {
        editor
          .chain()
          .focus()
          .setImage({ src: url, alt: altFromFileName(file.name) })
          .run();
      },
      onError: (failure) => setUploadError(errorMessage(failure, t("editor.uploadFailed"))),
    });
  }

  const editor = useEditor({
    extensions: [...formattingFor(compact), Markdown, Placeholder.configure({ placeholder: placeholder ?? "" })],
    content: value,
    contentType: "markdown",
    editorProps: {
      attributes: {
        id: editorId,
        role: "textbox",
        "aria-multiline": "true",
        "aria-labelledby": labelId,
        ...(error || hint ? { "aria-describedby": messageId } : {}),
        ...(error ? { "aria-invalid": "true" } : {}),
        class: cx("es-prose px-4 py-3 focus:outline-none", compact ? "min-h-24" : "min-h-72"),
      },
      handlePaste: (view, event) => insertImageFiles(event.clipboardData?.files, view.state.selection.from),
      handleDrop: (view, event) =>
        insertImageFiles((event as DragEvent).dataTransfer?.files, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos),
    },
    onUpdate: ({ editor: current }) => handlers.current.onChange(current.getMarkdown()),
    onBlur: () => handlers.current.onBlur?.(),
  });

  /** Handles pasted or dropped image files; returns true when it took them. */
  function insertImageFiles(files: FileList | undefined, position: number | undefined): boolean {
    const images = Array.from(files ?? []).filter((file) => file.type.startsWith("image/"));
    // Compact text has no images, so pasted or dropped ones are left to the browser, which ignores them.
    if (!editor || compact || images.length === 0) {
      return false;
    }
    if (position !== undefined) {
      editor.commands.setTextSelection(position);
    }
    for (const file of images) {
      uploadAndInsert(editor, file);
    }
    return true;
  }

  // Follow changes made outside the editor, such as loading a different article.
  useEffect(() => {
    if (editor && editor.getMarkdown() !== value) {
      editor.commands.setContent(value, { contentType: "markdown", emitUpdate: false });
    }
  }, [editor, value]);

  const message = error ?? uploadError;

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span id={labelId} className="text-[13px] font-medium text-ink">
        {label}
        {required ? <RequiredMark /> : null}
      </span>
      <div
        className={cx(
          "overflow-hidden rounded-control border bg-surface transition-[border-color,box-shadow] duration-150 focus-within:border-brand-500 focus-within:shadow-focus",
          error ? "border-danger" : "border-line-strong",
        )}
      >
        {editor ? (
          <Toolbar
            editor={editor}
            compact={compact}
            variables={variables}
            uploading={uploadImage.isPending}
            onPickImage={(file) => uploadAndInsert(editor, file)}
          />
        ) : null}
        <EditorContent editor={editor} />
      </div>
      {message ? (
        <p id={messageId} role="alert" className="text-[13px] text-danger">
          {message}
        </p>
      ) : null}
      {!message && hint ? (
        <p id={messageId} className="text-[13px] text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function formattingFor(compact: boolean) {
  if (compact) {
    return compactExtensions();
  }
  return articleExtensions();
}

function altFromFileName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");
}
