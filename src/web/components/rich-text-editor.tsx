import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import { Markdown } from "@tiptap/markdown";
import { Placeholder } from "@tiptap/extensions";
import { Bold, Code, Heading2, Heading3, ImagePlus, Italic, Link2, List, ListOrdered, Redo2, SquareCode, Strikethrough, TextQuote, Undo2 } from "lucide-react";
import { useUploadImage } from "../api/queries";
import { errorMessage, isValidUrl } from "../lib/validation";
import { cx } from "../lib/cx";
import { Button, IconButton } from "./button";
import { TextInput } from "./fields";
import { Modal } from "./modal";
import { Spinner } from "./states";

/**
 * A rich-text editor that reads and writes Markdown, so stored articles stay
 * plain Markdown for the API, MCP and AI agents while people edit visually.
 * Markdown shortcuts work too: "## " for a heading, "- " for a list, **bold**.
 * Images can be added from the toolbar, pasted or dropped; they upload first.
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
}

export function RichTextEditor({ label, value, onChange, onBlur, id, required = false, error, hint, placeholder }: RichTextEditorProps) {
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
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        // Markdown has no underline, so it would be lost on save.
        underline: false,
        link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
      }),
      Image,
      Markdown,
      Placeholder.configure({ placeholder: placeholder ?? "" }),
    ],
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
        class: "es-prose min-h-72 px-4 py-3 focus:outline-none",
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
    if (!editor || images.length === 0) {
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
        {required ? (
          <span className="ml-1 text-brand-ink" aria-hidden="true">
            *
          </span>
        ) : null}
      </span>
      <div
        className={cx(
          "overflow-hidden rounded-control border bg-surface transition-[border-color,box-shadow] duration-150 focus-within:border-brand-500 focus-within:shadow-focus",
          error ? "border-danger" : "border-line-strong",
        )}
      >
        {editor ? <Toolbar editor={editor} uploading={uploadImage.isPending} onPickImage={(file) => uploadAndInsert(editor, file)} /> : null}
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

function altFromFileName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");
}

interface ToolbarProps {
  editor: Editor;
  uploading: boolean;
  onPickImage: (file: File) => void;
}

function Toolbar({ editor, uploading, onPickImage }: ToolbarProps) {
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [linkOpen, setLinkOpen] = useState(false);

  // Only re-render the toolbar when one of these changes, not on every keystroke.
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive("bold"),
      italic: current.isActive("italic"),
      strike: current.isActive("strike"),
      code: current.isActive("code"),
      heading2: current.isActive("heading", { level: 2 }),
      heading3: current.isActive("heading", { level: 3 }),
      bulletList: current.isActive("bulletList"),
      orderedList: current.isActive("orderedList"),
      blockquote: current.isActive("blockquote"),
      codeBlock: current.isActive("codeBlock"),
      link: current.isActive("link"),
      canUndo: current.can().undo(),
      canRedo: current.can().redo(),
    }),
  });

  const chain = () => editor.chain().focus();

  return (
    <div role="toolbar" aria-label={t("editor.toolbar")} className="flex flex-wrap items-center gap-0.5 border-b border-line bg-paper px-1.5 py-1">
      <ToolButton label={t("editor.heading2")} active={state.heading2} onClick={() => chain().toggleHeading({ level: 2 }).run()}>
        <Heading2 className="size-4" />
      </ToolButton>
      <ToolButton label={t("editor.heading3")} active={state.heading3} onClick={() => chain().toggleHeading({ level: 3 }).run()}>
        <Heading3 className="size-4" />
      </ToolButton>
      <Divider />
      <ToolButton label={t("editor.bold")} active={state.bold} onClick={() => chain().toggleBold().run()}>
        <Bold className="size-4" />
      </ToolButton>
      <ToolButton label={t("editor.italic")} active={state.italic} onClick={() => chain().toggleItalic().run()}>
        <Italic className="size-4" />
      </ToolButton>
      <ToolButton label={t("editor.strike")} active={state.strike} onClick={() => chain().toggleStrike().run()}>
        <Strikethrough className="size-4" />
      </ToolButton>
      <ToolButton label={t("editor.code")} active={state.code} onClick={() => chain().toggleCode().run()}>
        <Code className="size-4" />
      </ToolButton>
      <Divider />
      <ToolButton label={t("editor.bulletList")} active={state.bulletList} onClick={() => chain().toggleBulletList().run()}>
        <List className="size-4" />
      </ToolButton>
      <ToolButton label={t("editor.orderedList")} active={state.orderedList} onClick={() => chain().toggleOrderedList().run()}>
        <ListOrdered className="size-4" />
      </ToolButton>
      <ToolButton label={t("editor.quote")} active={state.blockquote} onClick={() => chain().toggleBlockquote().run()}>
        <TextQuote className="size-4" />
      </ToolButton>
      <ToolButton label={t("editor.codeBlock")} active={state.codeBlock} onClick={() => chain().toggleCodeBlock().run()}>
        <SquareCode className="size-4" />
      </ToolButton>
      <Divider />
      <ToolButton label={t("editor.link")} active={state.link} onClick={() => setLinkOpen(true)}>
        <Link2 className="size-4" />
      </ToolButton>
      <ToolButton label={t("editor.image")} active={false} disabled={uploading} onClick={() => fileInputRef.current?.click()}>
        {uploading ? <Spinner size={14} /> : <ImagePlus className="size-4" />}
      </ToolButton>
      {/* Hidden: the toolbar button opens the system file picker. */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            onPickImage(file);
          }
          event.target.value = "";
        }}
      />
      <span className="ml-auto flex items-center gap-0.5">
        <ToolButton label={t("editor.undo")} active={false} disabled={!state.canUndo} onClick={() => chain().undo().run()}>
          <Undo2 className="size-4" />
        </ToolButton>
        <ToolButton label={t("editor.redo")} active={false} disabled={!state.canRedo} onClick={() => chain().redo().run()}>
          <Redo2 className="size-4" />
        </ToolButton>
      </span>
      <LinkDialog editor={editor} open={linkOpen} onClose={() => setLinkOpen(false)} />
    </div>
  );
}

function ToolButton({
  label,
  active,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <IconButton label={label} size="small" active={active} disabled={disabled} onClick={onClick} onMouseDown={(event) => event.preventDefault()}>
      {children}
    </IconButton>
  );
}

function Divider() {
  return <span className="mx-1 h-5 w-px bg-line" aria-hidden="true" />;
}

/** Add, change or remove the link on the selected text. */
function LinkDialog({ editor, open, onClose }: { editor: Editor; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const hasLink = editor.isActive("link");

  useEffect(() => {
    if (open) {
      const current = editor.getAttributes("link").href as string | undefined;
      setUrl(current ?? "");
      setError(null);
    }
  }, [open, editor]);

  function apply() {
    const trimmed = url.trim();
    if (!isValidUrl(trimmed)) {
      setError(t("editor.linkInvalid"));
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: trimmed }).run();
    onClose();
  }

  function remove() {
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={hasLink ? t("editor.editLink") : t("editor.addLink")}
      footer={
        <>
          {hasLink ? (
            <Button variant="danger" className="mr-auto" onClick={remove}>
              {t("editor.removeLink")}
            </Button>
          ) : null}
          <Button onClick={onClose}>{t("actions.cancel")}</Button>
          <Button variant="primary" onClick={apply}>
            {t("editor.applyLink")}
          </Button>
        </>
      }
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          apply();
        }}
      >
        <TextInput
          label={t("editor.linkUrl")}
          type="url"
          value={url}
          onChange={(event) => {
            setUrl(event.target.value);
            setError(null);
          }}
          placeholder="https://"
          error={error}
          required
        />
      </form>
    </Modal>
  );
}
