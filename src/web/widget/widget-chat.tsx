import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { Paperclip, Send, X } from "lucide-react";
import type { WidgetAttachment, WidgetRatingSettings } from "../../shared/types";
import { cx } from "../lib/cx";
import { formatBytes } from "../lib/format";
import { LinkedText } from "../components/linked-text";
import { AuthorMark } from "./author-mark";
import { DoneStep } from "./done-step";
import { RatingRequest } from "./rating-request";
import { AttachmentList } from "./attachment-list";
import type { ChatConversation, ChatEntry, ChatOpening, DownloadFile, ResumedChat, UploadFile } from "./chat-conversation";
import type { ChatProgress, ChatReply } from "./use-held-chat";
import { useWidgetUploads } from "./use-widget-uploads";
import type { PickedFile } from "../lib/use-file-uploads";
import { useLiveChat } from "./use-live-chat";
import { useSimulatedChat } from "./use-simulated-chat";
import type { LiveWidget } from "./widget-source";
import { WidgetBackButton, WidgetSpinner } from "./widget-ui";

/**
 * Live chat inside the widget, customer side, once the form has started it. In the settings
 * preview, and in the demo on mock data, the replies are simulated (useSimulatedChat);
 * widget.js and the demo against the Worker talk to the real chat API (useLiveChat).
 */

interface WidgetChatProps {
  opening: ChatOpening;
  brandColor: string;
  teamOnline: boolean;
  aiFirstResponder: boolean;
  /** How the "Chat ended" screen asks for a rating; null when ratings are off. */
  rating: WidgetRatingSettings | null;
  /** The widget's "Let customers attach files" setting. */
  filesAllowed: boolean;
  /** Leaves the chat's screen; the chat carries on. Null where the header above has Back and End chat. */
  onBack: (() => void) | null;
  /** The chat has ended and the customer is done with it. */
  onFinish: () => void;
  /** Hears what is in the conversation whenever it changes, and null when the chat goes. */
  onProgress: (progress: ChatProgress | null) => void;
}

export function WidgetChat(props: WidgetChatProps) {
  const { opening } = props;
  if (opening.kind === "live") {
    return <LiveConversation {...props} live={opening.live} opened={opening.chat} />;
  }
  return <SimulatedConversation {...props} teammateName={opening.teammateName} firstMessage={opening.message} />;
}

function SimulatedConversation(props: WidgetChatProps & { teammateName: string; firstMessage: string }) {
  const { teammateName, firstMessage, aiFirstResponder, filesAllowed, teamOnline } = props;
  const conversation = useSimulatedChat({ teammateName, firstMessage, aiFirstResponder, filesAllowed, teamOnline });
  return <ConversationView {...props} conversation={conversation} />;
}

function LiveConversation(props: WidgetChatProps & { live: LiveWidget; opened: ResumedChat }) {
  const { live, opened, filesAllowed, teamOnline } = props;
  const conversation = useLiveChat({ live, opened, filesAllowed, teamOnline });
  return <ConversationView {...props} conversation={conversation} />;
}

interface ConversationViewProps extends WidgetChatProps {
  conversation: ChatConversation;
}

/** The transcript and composer, then "Chat ended" with the rating question once either side ends it. */
function ConversationView({ brandColor, rating, onBack, onFinish, onProgress, conversation }: ConversationViewProps) {
  const { t } = useTranslation("widget");
  const [ended, setEnded] = useState(false);
  const { entries, conversationId } = conversation;

  function end() {
    conversation.end();
    setEnded(true);
  }
  // The header above ends the chat with this too, so it stays one function whatever this render's `end` is.
  const latestEnd = useRef(end);
  latestEnd.current = end;
  const endChat = useCallback(() => latestEnd.current(), []);
  const isOver = ended || conversation.endedByTeam;

  useEffect(() => onProgress({ entries, conversationId, end: isOver ? null : endChat }), [entries, conversationId, isOver, endChat, onProgress]);
  useEffect(() => () => onProgress(null), [onProgress]);

  const chatEnded = (
    <DoneStep brandColor={brandColor} title={t("chat.endedTitle")} onBack={onFinish} showTick={false}>
      {rating ? <RatingRequest brandColor={brandColor} settings={rating} onRate={conversation.rate} /> : null}
    </DoneStep>
  );
  if (ended) {
    return chatEnded;
  }
  // The team's last reply may be one the customer hasn't read yet, so the conversation stays.
  if (conversation.endedByTeam) {
    return (
      <div className="flex h-full flex-col">
        <Transcript entries={entries} brandColor={brandColor} typingAuthor={null} downloadFile={conversation.downloadFile} />
        <div className="shrink-0 border-t border-widget-line">{chatEnded}</div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      {onBack ? (
        <div className="flex items-center justify-between gap-2.5 border-b border-widget-line px-[18px] py-3">
          <WidgetBackButton onBack={onBack} />
          <button type="button" onClick={endChat} className="text-[14px] font-semibold text-widget-muted hover:text-widget-text">
            {t("chat.end")}
          </button>
        </div>
      ) : null}
      <Transcript entries={entries} brandColor={brandColor} typingAuthor={conversation.typingAuthor} downloadFile={conversation.downloadFile} />
      {conversation.error ? (
        <p role="alert" className="px-3 pb-1 text-[13px] text-[var(--es-red)]">
          {conversation.error}
        </p>
      ) : null}
      <Composer brandColor={brandColor} uploadFile={conversation.uploadFile} onSend={conversation.send} onTypingChange={conversation.setTyping} />
    </div>
  );
}

function scrollToEnd(list: HTMLElement) {
  list.scrollTop = list.scrollHeight;
}

interface TranscriptProps {
  entries: ChatEntry[];
  brandColor: string;
  typingAuthor: string | null;
  downloadFile: DownloadFile | null;
}

export function Transcript({ entries, brandColor, typingAuthor, downloadFile }: TranscriptProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const namesAuthors = hasSeveralAuthors(entries);

  // Follow the newest message.
  useEffect(() => {
    if (listRef.current) {
      scrollToEnd(listRef.current);
    }
  }, [entries.length, typingAuthor]);

  // A list that was hidden can't be scrolled: go to its end when it shows again, and keep to it when the widget changes size.
  useEffect(() => {
    const list = listRef.current;
    if (!list) {
      return;
    }
    const observer = new ResizeObserver(() => scrollToEnd(list));
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={listRef} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-[18px]" aria-live="polite">
      {entries.map((entry) => (
        <ChatLine key={entry.id} entry={entry} namesAuthor={namesAuthors} brandColor={brandColor} downloadFile={downloadFile} />
      ))}
      {typingAuthor ? <TypingLine author={typingAuthor} entries={entries} brandColor={brandColor} /> : null}
    </div>
  );
}

/** One person's replies need no name over each; with more of them, or the AI too, they do. */
function hasSeveralAuthors(entries: ChatEntry[]): boolean {
  const authors = new Set<string>();
  for (const entry of entries) {
    if (entry.kind === "agent") {
      authors.add(entry.author);
    }
  }
  return authors.size > 1;
}

/** Three moving dots where the reply will be. */
function TypingLine({ author, entries, brandColor }: { author: string; entries: ChatEntry[]; brandColor: string }) {
  const { t } = useTranslation("widget");
  const isTypist = (entry: ChatEntry): entry is ChatReply => entry.kind === "agent" && entry.author === author;
  const earlierReply = entries.find(isTypist);
  return (
    <div className="flex items-end gap-2 self-start">
      <AuthorMark name={author} ai={earlierReply?.ai ?? false} photoUrl={earlierReply?.photoUrl ?? null} brandColor={brandColor} />
      <span className="sr-only">{t("chat.typing", { name: author })}</span>
      <div className="flex gap-1 rounded-2xl rounded-bl-md bg-widget-sunken px-3.5 py-[15px]" aria-hidden="true">
        <span className="es-typing-dot size-1.5 rounded-full bg-widget-muted" />
        <span className="es-typing-dot size-1.5 rounded-full bg-widget-muted" />
        <span className="es-typing-dot size-1.5 rounded-full bg-widget-muted" />
      </div>
    </div>
  );
}

interface ChatLineProps {
  entry: ChatEntry;
  namesAuthor: boolean;
  brandColor: string;
  downloadFile: DownloadFile | null;
}

function ChatLine({ entry, namesAuthor, brandColor, downloadFile }: ChatLineProps) {
  if (entry.kind === "event") {
    return <p className="text-center text-xs text-widget-muted">{entry.text}</p>;
  }
  // A message can be files alone, like an email with only an attachment.
  const hasText = entry.text.trim() !== "";
  if (entry.kind === "customer") {
    return (
      <div className="flex max-w-[80%] flex-col items-end gap-1 self-end">
        {hasText ? (
          <div
            className="rounded-2xl rounded-br-md px-3.5 py-2.5 text-[14px] leading-[1.45] break-words whitespace-pre-wrap text-white"
            style={{ backgroundColor: brandColor }}
          >
            <LinkedText text={entry.text} linkClassName="wrap-anywhere underline" markdownLinks={false} />
          </div>
        ) : null}
        <AttachmentList attachments={entry.attachments} downloadFile={downloadFile} alignEnd />
      </div>
    );
  }
  return (
    <div className="flex max-w-[85%] items-end gap-2 self-start">
      <AuthorMark name={entry.author} ai={entry.ai} photoUrl={entry.photoUrl} brandColor={brandColor} />
      <div className="flex flex-col gap-0.5">
        {namesAuthor ? <span className="text-xs text-widget-muted">{entry.author}</span> : <span className="sr-only">{entry.author}</span>}
        {hasText ? (
          <div className="rounded-2xl rounded-bl-md bg-widget-sunken px-3.5 py-2.5 text-[14px] leading-[1.45] break-words whitespace-pre-wrap text-widget-text">
            <LinkedText text={entry.text} linkClassName="wrap-anywhere underline" markdownLinks />
          </div>
        ) : null}
        <AttachmentList attachments={entry.attachments} downloadFile={downloadFile} alignEnd={false} />
      </div>
    </div>
  );
}

interface ComposerProps {
  brandColor: string;
  /** Uploads a picked file; null hides the paperclip (files are off). */
  uploadFile: UploadFile | null;
  /** Resolves false when the message couldn't be sent. */
  onSend: (text: string, attachments: WidgetAttachment[]) => Promise<boolean>;
  /** The draft has text in it, or is empty again. */
  onTypingChange: (typing: boolean) => void;
}

export function Composer({ brandColor, uploadFile, onSend, onTypingChange }: ComposerProps) {
  const { t } = useTranslation("widget");
  const [text, setText] = useState("");
  const uploads = useWidgetUploads(uploadFile);
  const fileInput = useRef<HTMLInputElement>(null);
  const hasSomething = text.trim() !== "" || uploads.uploaded.length > 0;
  const canSend = hasSomething && !uploads.uploading;

  function change(next: string) {
    setText(next);
    onTypingChange(next.trim() !== "");
  }

  /** A message that couldn't be sent goes back in the composer, ahead of anything typed since. */
  function giveBack(unsent: string, attachments: WidgetAttachment[]) {
    setText((current) => {
      if (current.trim() === "") {
        return unsent;
      }
      return `${unsent}\n${current}`;
    });
    uploads.restore(attachments);
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (!canSend) {
      return;
    }
    const trimmed = text.trim();
    const attachments = uploads.uploaded;
    // The message shows in the transcript while it's on its way.
    setText("");
    uploads.clear();
    const sent = await onSend(trimmed, attachments);
    if (!sent) {
      giveBack(trimmed, attachments);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends, Shift+Enter adds a new line: the convention in chat windows.
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void submit();
    }
  }

  function pickFiles(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files;
    if (picked) {
      uploads.add(Array.from(picked));
    }
    // The same file can be picked again after it was removed.
    event.target.value = "";
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="mx-3.5 mb-3.5 flex shrink-0 flex-col rounded-xl border border-widget-field focus-within:border-widget-muted"
    >
      <PickedFiles files={uploads.files} refusals={uploads.refusals} onRemove={uploads.remove} />
      <div className="flex items-end gap-1.5 p-[5px]">
        {uploadFile ? (
          <>
            <input ref={fileInput} type="file" multiple className="hidden" onChange={pickFiles} />
            <button
              type="button"
              aria-label={t("form.attach")}
              onClick={() => fileInput.current?.click()}
              className="flex size-9 shrink-0 items-center justify-center rounded-md text-widget-muted hover:bg-widget-sunken"
            >
              <Paperclip className="size-4" aria-hidden="true" />
            </button>
          </>
        ) : null}
        <label htmlFor="widget-chat-input" className="sr-only">
          {t("chat.inputLabel")}
        </label>
        <textarea
          id="widget-chat-input"
          rows={1}
          value={text}
          onChange={(event) => change(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={t("chat.inputPlaceholder")}
          className="max-h-24 min-h-9 flex-1 resize-none bg-transparent px-1.5 py-[7px] text-[14px] text-widget-text placeholder:text-widget-muted focus:outline-none focus-visible:shadow-none"
        />
        <button
          type="submit"
          aria-label={t("chat.send")}
          disabled={!canSend}
          className={cx("flex size-9 shrink-0 items-center justify-center rounded-[9px] text-white transition-opacity", !canSend && "opacity-40")}
          style={{ backgroundColor: brandColor }}
        >
          <Send className="size-4" aria-hidden="true" />
        </button>
      </div>
    </form>
  );
}

/** The files on the message being written, each removable, and the ones that were refused. */
interface PickedFilesProps {
  files: PickedFile<WidgetAttachment>[];
  refusals: string[];
  onRemove: (key: string) => void;
}

function PickedFiles({ files, refusals, onRemove }: PickedFilesProps) {
  const { t } = useTranslation("widget");
  if (files.length === 0 && refusals.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-col gap-1 px-3 pt-2">
      {files.map((picked) => (
        <div key={picked.key} className="flex flex-col gap-0.5">
          <span className="inline-flex max-w-full items-center gap-1.5 self-start rounded-lg border border-widget-line px-2 py-1 text-[13px]">
            {picked.status === "uploading" ? <WidgetSpinner /> : <Paperclip className="size-3.5 shrink-0 text-widget-muted" aria-hidden="true" />}
            <span className="min-w-0 truncate">{picked.fileName}</span>
            <span className="shrink-0 text-widget-muted">{formatBytes(picked.sizeBytes)}</span>
            <button
              type="button"
              aria-label={t("files.remove", { name: picked.fileName })}
              onClick={() => onRemove(picked.key)}
              className="shrink-0 text-widget-muted hover:text-widget-text"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </span>
          {picked.error ? (
            <span role="alert" className="text-xs text-[var(--es-red)]">
              {picked.error}
            </span>
          ) : null}
        </div>
      ))}
      {refusals.map((refusal) => (
        <span key={refusal} role="alert" className="text-xs text-[var(--es-red)]">
          {refusal}
        </span>
      ))}
    </div>
  );
}
