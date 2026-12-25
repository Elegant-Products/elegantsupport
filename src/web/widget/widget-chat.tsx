import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Paperclip, Send, X } from "lucide-react";
import type { WidgetAttachment, WidgetFieldRule, WidgetRatingSettings } from "../../shared/types";
import { cx } from "../lib/cx";
import { formatBytes } from "../lib/format";
import { AuthorMark } from "./author-mark";
import { AwayState, DetailsStep } from "./chat-steps";
import { DoneStep } from "./done-step";
import { RatingRequest } from "./rating-request";
import { AttachmentList } from "./attachment-list";
import type { ChatConversation, ChatEntry, DownloadFile, ResumedChat, UploadFile } from "./chat-conversation";
import type { ChatProgress, ChatReply } from "./use-held-chat";
import { useWidgetUploads } from "./use-widget-uploads";
import type { PickedFile } from "../lib/use-file-uploads";
import { useLiveChat } from "./use-live-chat";
import { useSimulatedChat } from "./use-simulated-chat";
import { TurnstileCheck, useTurnstileToken, type TurnstileToken } from "./turnstile-check";
import { keepVisitorEmail, readVisitorToken } from "./visitor-memory";
import type { LiveWidget, WidgetChatMode } from "./widget-source";
import { WidgetBackButton, WidgetSpinner } from "./widget-ui";

/**
 * Live chat inside the widget, customer side. In the settings preview, and in the
 * demo on mock data, the replies are simulated (useSimulatedChat); widget.js and the
 * demo against the Worker talk to the real chat API (useLiveChat).
 */

/** "checking": asking the server whether this returning visitor confirmed their email, before asking for it. */
type ChatStage = "checking" | "details" | "chatting" | "ended";

interface WidgetChatProps {
  brandColor: string;
  teamOnline: boolean;
  aiFirstResponder: boolean;
  emailRule: Exclude<WidgetFieldRule, "hidden">;
  /** The email the visitor last typed, to start the details step with; empty when there's none. */
  knownEmail: string;
  /** How the "Chat ended" screen asks for a rating; null when ratings are off. */
  rating: WidgetRatingSettings | null;
  mode: WidgetChatMode;
  /** The widget's "Let customers attach files" setting. */
  filesAllowed: boolean;
  /** Leaves the chat's screen; a chat that has started carries on. Null where the header above has Back and End chat. */
  onBack: (() => void) | null;
  /** The chat has ended and the customer is done with it. */
  onFinish: () => void;
  /** When the team is away, the chat becomes a message we answer by email. */
  onLeaveMessage: () => void;
  /** A chat still open, picked up again; null for a new chat. */
  resume: ResumedChat | null;
  /** The customer has written in this chat. */
  started: boolean;
  /** Hears what is in the conversation whenever it changes, and null when the chat goes. */
  onProgress: (progress: ChatProgress | null) => void;
}

/** Where a chat starts when the visitor's email isn't known: the details step only when the settings require an email. */
function stageWithoutEmail(emailRule: Exclude<WidgetFieldRule, "hidden">): ChatStage {
  if (emailRule === "required") {
    return "details";
  }
  return "chatting";
}

function firstStage(props: WidgetChatProps): ChatStage {
  if (props.resume !== null) {
    return "chatting";
  }
  // A returning visitor may have confirmed their email in their conversations: then it isn't asked again.
  if (props.mode.kind === "live" && readVisitorToken(props.mode.embedKey) !== null) {
    return "checking";
  }
  return stageWithoutEmail(props.emailRule);
}

/** The email this browser's visitor confirmed with a code; null when there's none, or it can't be read. */
async function readConfirmedEmail(live: LiveWidget): Promise<string | null> {
  const visitorToken = readVisitorToken(live.embedKey);
  if (visitorToken === null) {
    return null;
  }
  try {
    const history = await live.api.listConversations(visitorToken);
    return history.verifiedEmail;
  } catch {
    return null;
  }
}

export function WidgetChat(props: WidgetChatProps) {
  const { t } = useTranslation("widget");
  const [stage, setStage] = useState<ChatStage>(() => firstStage(props));
  const [email, setEmail] = useState("");
  const { brandColor, onBack, mode, emailRule } = props;

  useEffect(() => {
    if (stage !== "checking" || mode.kind !== "live") {
      return;
    }
    let current = true;
    void readConfirmedEmail(mode).then((confirmedEmail) => {
      if (!current) {
        return;
      }
      if (confirmedEmail !== null) {
        setEmail(confirmedEmail);
        setStage("chatting");
        return;
      }
      setStage(stageWithoutEmail(emailRule));
    });
    return () => {
      current = false;
    };
  }, [stage, mode, emailRule]);

  function start(givenEmail: string) {
    if (mode.kind === "live") {
      keepVisitorEmail(mode.embedKey, givenEmail);
    }
    setEmail(givenEmail);
    setStage("chatting");
  }

  // A chat that has started carries on even if everyone has gone offline since.
  if (!props.teamOnline && !props.started) {
    return <AwayState brandColor={brandColor} onBack={onBack} onLeaveMessage={props.onLeaveMessage} />;
  }
  if (stage === "checking") {
    return (
      <p className="flex items-center gap-2 p-4 text-[14px] text-widget-muted">
        <WidgetSpinner />
        {t("chat.checking")}
      </p>
    );
  }
  if (stage === "details") {
    return <DetailsStep brandColor={brandColor} knownEmail={props.knownEmail} onBack={onBack} onStart={start} />;
  }
  const ended = stage === "ended";
  const markEnded = () => setStage("ended");
  if (props.mode.kind === "live") {
    return <LiveConversation {...props} live={props.mode} email={email} ended={ended} onEnd={markEnded} />;
  }
  return <SimulatedConversation {...props} teammateName={props.mode.teammateName} ended={ended} onEnd={markEnded} />;
}

interface ConversationProps extends WidgetChatProps {
  ended: boolean;
  onEnd: () => void;
}

function SimulatedConversation(props: ConversationProps & { teammateName: string }) {
  const conversation = useSimulatedChat({ aiFirstResponder: props.aiFirstResponder, teammateName: props.teammateName, filesAllowed: props.filesAllowed });
  return <ConversationView {...props} conversation={conversation} spamCheck={null} />;
}

/** With spam protection on, the spam check sits above the composer until the first message starts the chat. */
function LiveConversation(props: ConversationProps & { live: Extract<WidgetChatMode, { kind: "live" }>; email: string }) {
  const turnstile = useTurnstileToken();
  const frameUrl = props.live.turnstileFrameUrl;
  let checkToken: TurnstileToken | null = null;
  if (frameUrl) {
    checkToken = turnstile;
  }
  const conversation = useLiveChat({
    api: props.live.api,
    embedKey: props.live.embedKey,
    email: props.email,
    turnstile: checkToken,
    resume: props.resume,
    filesAllowed: props.filesAllowed,
  });
  let spamCheck: ReactNode = null;
  if (frameUrl && !conversation.started) {
    spamCheck = <TurnstileCheck frameUrl={frameUrl} check={turnstile} className="px-3 pb-2" />;
  }
  return <ConversationView {...props} conversation={conversation} spamCheck={spamCheck} />;
}

interface ConversationViewProps extends ConversationProps {
  conversation: ChatConversation;
  /** Shown above the composer: the spam check before a live chat starts. */
  spamCheck: ReactNode;
}

/** The transcript and composer, then "Chat ended" with the rating question once either side ends it. */
function ConversationView({ brandColor, rating, ended, onEnd, onBack, onFinish, onProgress, conversation, spamCheck }: ConversationViewProps) {
  const { t } = useTranslation("widget");
  const { entries, conversationId } = conversation;

  function end() {
    conversation.end();
    onEnd();
  }
  // The header above ends the chat with this too, so it stays one function whatever this render's `end` is.
  const latestEnd = useRef(end);
  latestEnd.current = end;
  const endChat = useCallback(() => latestEnd.current(), []);
  const isOver = ended || conversation.endedByTeam;

  useEffect(() => onProgress({ entries, conversationId, end: isOver ? null : endChat }), [entries, conversationId, isOver, endChat, onProgress]);
  useEffect(() => () => onProgress(null), [onProgress]);

  const chatEnded = (
    <DoneStep brandColor={brandColor} title={t("chat.endedTitle")} body={t("chat.endedBody")} onBack={onFinish} showTick={false}>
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
      {spamCheck}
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
            {entry.text}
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
            {entry.text}
          </div>
        ) : null}
        <AttachmentList attachments={entry.attachments} downloadFile={downloadFile} alignEnd={false} />
      </div>
    </div>
  );
}

interface ComposerProps {
  brandColor: string;
  /** Uploads a picked file; null hides the paperclip (files are off, or the chat hasn't started yet). */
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
