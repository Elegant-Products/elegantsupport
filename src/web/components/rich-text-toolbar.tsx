import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  Bold,
  Braces,
  ChevronDown,
  Code,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Redo2,
  SquareCode,
  Strikethrough,
  Table,
  TextQuote,
  Undo2,
  Video,
} from "lucide-react";
import { youtubeIdOf } from "../../shared/videos";
import { isValidUrl } from "../lib/validation";
import { Button, IconButton } from "./button";
import { TextInput } from "./fields";
import { Menu, MenuDivider, MenuItem } from "./menu";
import { Modal } from "./modal";
import { Spinner } from "./states";

/** A placeholder the Insert variable menu can put in the text, like {agent.name}. */
export interface EditorVariable {
  token: string;
  label: string;
}

interface ToolbarProps {
  editor: Editor;
  /** Text formatting and links only: no headings, lists, quotes, code, tables, images or videos. */
  compact: boolean;
  /** Shown in an Insert variable menu when there are any. */
  variables: EditorVariable[];
  uploading: boolean;
  onPickImage: (file: File) => void;
}

type ToolbarState = ReturnType<typeof readToolbarState>;

function readToolbarState({ editor: current }: { editor: Editor }) {
  return {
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
    table: current.isActive("table"),
    canUndo: current.can().undo(),
    canRedo: current.can().redo(),
  };
}

/** Formatting buttons, links, images, videos and tables above the editor. */
export function Toolbar({ editor, compact, variables, uploading, onPickImage }: ToolbarProps) {
  const { t } = useTranslation();
  const [linkOpen, setLinkOpen] = useState(false);

  // Only re-render the toolbar when one of these changes, not on every keystroke.
  const state = useEditorState({ editor, selector: readToolbarState });
  const chain = () => editor.chain().focus();

  return (
    <div role="toolbar" aria-label={t("editor.toolbar")} className="flex flex-wrap items-center gap-0.5 border-b border-line bg-paper px-1.5 py-1">
      {compact ? null : <HeadingTools editor={editor} state={state} />}
      <ToolButton label={t("editor.bold")} active={state.bold} onClick={() => chain().toggleBold().run()}>
        <Bold className="size-4" />
      </ToolButton>
      <ToolButton label={t("editor.italic")} active={state.italic} onClick={() => chain().toggleItalic().run()}>
        <Italic className="size-4" />
      </ToolButton>
      <ToolButton label={t("editor.strike")} active={state.strike} onClick={() => chain().toggleStrike().run()}>
        <Strikethrough className="size-4" />
      </ToolButton>
      {compact ? null : (
        <ToolButton label={t("editor.code")} active={state.code} onClick={() => chain().toggleCode().run()}>
          <Code className="size-4" />
        </ToolButton>
      )}
      <Divider />
      {compact ? null : <BlockTools editor={editor} state={state} />}
      <ToolButton label={t("editor.link")} active={state.link} onClick={() => setLinkOpen(true)}>
        <Link2 className="size-4" />
      </ToolButton>
      {compact ? null : (
        <>
          <ImageTool uploading={uploading} onPickImage={onPickImage} />
          <VideoTool editor={editor} />
          <TableMenu editor={editor} inTable={state.table} />
        </>
      )}
      {variables.length > 0 ? (
        <>
          <Divider />
          <VariablesMenu editor={editor} variables={variables} />
        </>
      ) : null}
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

function HeadingTools({ editor, state }: { editor: Editor; state: ToolbarState }) {
  const { t } = useTranslation();
  const chain = () => editor.chain().focus();
  return (
    <>
      <ToolButton label={t("editor.heading2")} active={state.heading2} onClick={() => chain().toggleHeading({ level: 2 }).run()}>
        <Heading2 className="size-4" />
      </ToolButton>
      <ToolButton label={t("editor.heading3")} active={state.heading3} onClick={() => chain().toggleHeading({ level: 3 }).run()}>
        <Heading3 className="size-4" />
      </ToolButton>
      <Divider />
    </>
  );
}

/** Lists, quotes and code blocks. */
function BlockTools({ editor, state }: { editor: Editor; state: ToolbarState }) {
  const { t } = useTranslation();
  const chain = () => editor.chain().focus();
  return (
    <>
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
    </>
  );
}

function ImageTool({ uploading, onPickImage }: { uploading: boolean; onPickImage: (file: File) => void }) {
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement>(null);
  return (
    <>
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
    </>
  );
}

/** Inserts a table, or changes the one the cursor is in. */
function TableMenu({ editor, inTable }: { editor: Editor; inTable: boolean }) {
  const { t } = useTranslation();
  const chain = () => editor.chain().focus();
  return (
    <Menu
      width={220}
      trigger={(props) => (
        <IconButton {...props} label={t("editor.table")} size="small" active={inTable} onMouseDown={(event) => event.preventDefault()}>
          <Table className="size-4" />
        </IconButton>
      )}
    >
      {inTable ? (
        <>
          <MenuItem onSelect={() => chain().addRowAfter().run()}>{t("editor.addRow")}</MenuItem>
          <MenuItem onSelect={() => chain().addColumnAfter().run()}>{t("editor.addColumn")}</MenuItem>
          <MenuDivider />
          <MenuItem onSelect={() => chain().deleteRow().run()}>{t("editor.deleteRow")}</MenuItem>
          <MenuItem onSelect={() => chain().deleteColumn().run()}>{t("editor.deleteColumn")}</MenuItem>
          <MenuItem danger onSelect={() => chain().deleteTable().run()}>
            {t("editor.deleteTable")}
          </MenuItem>
        </>
      ) : (
        <MenuItem onSelect={() => chain().insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run()}>{t("editor.insertTable")}</MenuItem>
      )}
    </Menu>
  );
}

/**
 * The fields of a toolbar dialog, where Enter does the same as its main button. Not a <form>:
 * the editor often sits inside one, and the browser doesn't tell React when a form inside a
 * form is submitted, so Enter would reload the page and lose the text.
 */
function DialogFields({ onEnter, children }: { onEnter: () => void; children: ReactNode }) {
  return (
    <div
      className="flex flex-col gap-4"
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          onEnter();
        }
      }}
    >
      {children}
    </div>
  );
}

function VideoTool({ editor }: { editor: Editor }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <ToolButton label={t("editor.video")} active={false} onClick={() => setOpen(true)}>
        <Video className="size-4" />
      </ToolButton>
      <VideoLinkDialog editor={editor} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

interface VideoLinkErrors {
  url: string | null;
  title: string | null;
}

const NO_VIDEO_ERRORS: VideoLinkErrors = { url: null, title: null };

/** Asks for a YouTube link and a title, and puts the video at the cursor. */
function VideoLinkDialog({ editor, open, onClose }: { editor: Editor; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [errors, setErrors] = useState(NO_VIDEO_ERRORS);

  useEffect(() => {
    if (open) {
      setUrl("");
      setTitle("");
      setErrors(NO_VIDEO_ERRORS);
    }
  }, [open]);

  function insert() {
    const address = url.trim();
    const videoTitle = title.trim();
    const found: VideoLinkErrors = {
      url: youtubeIdOf(address) === null ? t("editor.videoUrlInvalid") : null,
      title: videoTitle === "" ? t("editor.videoTitleRequired") : null,
    };
    if (found.url !== null || found.title !== null) {
      setErrors(found);
      return;
    }
    editor.chain().focus().setImage({ src: address, alt: videoTitle }).run();
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("editor.video")}
      footer={
        <>
          <Button onClick={onClose}>{t("actions.cancel")}</Button>
          <Button variant="primary" onClick={insert}>
            {t("editor.applyVideo")}
          </Button>
        </>
      }
    >
      <DialogFields onEnter={insert}>
        <TextInput
          label={t("editor.videoUrl")}
          type="url"
          value={url}
          onChange={(event) => {
            setUrl(event.target.value);
            setErrors({ ...errors, url: null });
          }}
          placeholder="https://www.youtube.com/watch?v="
          error={errors.url}
          required
        />
        <TextInput
          label={t("editor.videoTitle")}
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            setErrors({ ...errors, title: null });
          }}
          hint={t("editor.videoTitleHint")}
          error={errors.title}
          required
        />
      </DialogFields>
    </Modal>
  );
}

/** Puts a variable like {agent.name} at the cursor. */
function VariablesMenu({ editor, variables }: { editor: Editor; variables: EditorVariable[] }) {
  const { t } = useTranslation();
  return (
    <Menu
      width={240}
      trigger={(props) => (
        <Button {...props} variant="ghost" size="small" icon={<Braces className="size-4" aria-hidden="true" />} onMouseDown={(event) => event.preventDefault()}>
          {t("editor.insertVariable")}
          <ChevronDown className="size-3.5 text-muted" aria-hidden="true" />
        </Button>
      )}
    >
      {variables.map((variable) => (
        <MenuItem
          key={variable.token}
          hint={<code className="font-mono">{variable.token}</code>}
          onSelect={() => editor.chain().focus().insertContent(variable.token).run()}
        >
          {variable.label}
        </MenuItem>
      ))}
    </Menu>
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
      <DialogFields onEnter={apply}>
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
      </DialogFields>
    </Modal>
  );
}
