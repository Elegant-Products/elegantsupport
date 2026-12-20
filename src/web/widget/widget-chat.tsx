import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Paperclip, SendHorizontal, Sparkles } from "lucide-react";
import type { WidgetChatSession, WidgetFieldRule, WidgetRatingSettings } from "../../shared/types";
import { cx } from "../lib/cx";
import { initials } from "../lib/format";
import { AwayState, DetailsStep } from "./chat-steps";
import { DoneStep } from "./done-step";
import { RatingRequest } from "./rating-request";
import { AttachmentList } from "./attachment-list";
import type { ChatConversation, ChatEntry, DownloadFile } from "./chat-conversation";
import { useLiveChat } from "./use-live-chat";
import { useSimulatedChat } from "./use-simulated-chat";
import { TurnstileCheck, useTurnstileToken, type TurnstileToken } from "./turnstile-check";
import type { WidgetChatMode } from "./widget-source";
import { WidgetBackButton } from "./widget-ui";

/**
 * Live chat inside the widget, customer side. In the settings preview, and in the
 * demo on mock data, the replies are simulated (useSimulatedChat); widget.js and the
 * demo against the Worker talk to the real chat API (useLiveChat).
 */

type ChatStage = "details" | "chatting" | "ended";

interface WidgetChatProps {
  brandColor: string;
  teamOnline: boolean;
  aiFirstResponder: boolean;
  emailRule: Exclude<WidgetFieldRule, "hidden">;
  /** How the "Chat ended" screen asks for a rating; null when ratings are off. */
  rating: WidgetRatingSettings | null;
  mode: WidgetChatMode;
  /** Show the composer's "Attach a file" button. */
  canAttachFiles: boolean;
  onBack: () => void;
  /** When the team is away, the chat becomes a message we answer by email. */
  onLeaveMessage: () => void;
  /** A chat still open, picked up again from the visitor's conversations; null for a new chat. */
  resume: WidgetChatSession | null;
}

function firstStage(props: WidgetChatProps): ChatStage {
  if (props.resume === null && props.emailRule === "required") {
    return "details";
  }
  return "chatting";
}

export function WidgetChat(props: WidgetChatProps) {
  const [stage, setStage] = useState<ChatStage>(() => firstStage(props));
  const [email, setEmail] = useState("");
  const { brandColor, onBack } = props;

  function start(givenEmail: string) {
    setEmail(givenEmail);
    setStage("chatting");
  }

  // A chat picked up again carries on even if everyone has gone offline since.
  if (!props.teamOnline && props.resume === null) {
    return <AwayState brandColor={brandColor} onBack={onBack} onLeaveMessage={props.onLeaveMessage} />;
  }
  if (stage === "details") {
    return <DetailsStep brandColor={brandColor} onBack={onBack} onStart={start} />;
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
  const conversation = useSimulatedChat({ aiFirstResponder: props.aiFirstResponder, teammateName: props.teammateName });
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
  const conversation = useLiveChat({ api: props.live.api, embedKey: props.live.embedKey, email: props.email, turnstile: checkToken, resume: props.resume });
  let spamCheck: ReactNode = null;
  if (frameUrl && !conversation.started) {
    spamCheck = (
      <div className="px-3 pb-2">
        <TurnstileCheck frameUrl={frameUrl} check={turnstile} />
      </div>
    );
  }
  return <ConversationView {...props} conversation={conversation} spamCheck={spamCheck} />;
}

interface ConversationViewProps extends ConversationProps {
  conversation: ChatConversation;
  /** Shown above the composer: the spam check before a live chat starts. */
  spamCheck: ReactNode;
}

/** The transcript and composer, then "Chat ended" with the rating question once either side ends it. */
function ConversationView({ brandColor, rating, canAttachFiles, ended, onEnd, onBack, conversation, spamCheck }: ConversationViewProps) {
  const { t } = useTranslation("widget");

  if (ended || conversation.endedByTeam) {
    return (
      <DoneStep brandColor={brandColor} title={t("chat.endedTitle")} body={t("chat.endedBody")} onBack={onBack} showTick={false}>
        {rating ? <RatingRequest brandColor={brandColor} settings={rating} onRate={conversation.rate} /> : null}
      </DoneStep>
    );
  }

  function end() {
    conversation.end();
    onEnd();
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-widget-line px-3 py-2">
        <WidgetBackButton onBack={onBack} />
        <button type="button" onClick={end} className="text-xs font-medium text-widget-muted hover:text-widget-text">
          {t("chat.end")}
        </button>
      </div>
      <Transcript entries={conversation.entries} brandColor={brandColor} typingAuthor={conversation.typingAuthor} downloadFile={conversation.downloadFile} />
      {conversation.error ? (
        <p role="alert" className="px-3 pb-1 text-xs text-[var(--es-red)]">
          {conversation.error}
        </p>
      ) : null}
      {spamCheck}
      <Composer brandColor={brandColor} canAttachFiles={canAttachFiles} onSend={conversation.send} onTypingChange={conversation.setTyping} />
    </div>
  );
}

interface TranscriptProps {
  entries: ChatEntry[];
  brandColor: string;
  typingAuthor: string | null;
  downloadFile: DownloadFile | null;
}

export function Transcript({ entries, brandColor, typingAuthor, downloadFile }: TranscriptProps) {
  const { t } = useTranslation("widget");
  const endRef = useRef<HTMLDivElement>(null);

  // Follow the newest message.
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [entries.length, typingAuthor]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-3 py-3" aria-live="polite">
      {entries.map((entry) => (
        <ChatLine key={entry.id} entry={entry} brandColor={brandColor} downloadFile={downloadFile} />
      ))}
      {typingAuthor ? <p className="text-xs text-widget-muted">{t("chat.typing", { name: typingAuthor })}</p> : null}
      <div ref={endRef} />
    </div>
  );
}

function ChatLine({ entry, brandColor, downloadFile }: { entry: ChatEntry; brandColor: string; downloadFile: DownloadFile | null }) {
  if (entry.kind === "event") {
    return <p className="text-center text-[11px] text-widget-muted">{entry.text}</p>;
  }
  // A message can be files alone, like an email with only an attachment.
  const hasText = entry.text.trim() !== "";
  if (entry.kind === "customer") {
    return (
      <div className="flex max-w-[80%] flex-col items-end gap-1 self-end">
        {hasText ? (
          <div
            className="rounded-2xl rounded-br-md px-3 py-2 text-[13px] leading-relaxed break-words whitespace-pre-wrap text-white"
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
      <AuthorMark name={entry.author} ai={entry.ai} brandColor={brandColor} />
      <div className="flex flex-col gap-0.5">
        <span className="text-[11px] text-widget-muted">{entry.author}</span>
        {hasText ? (
          <div className="rounded-2xl rounded-bl-md bg-widget-sunken px-3 py-2 text-[13px] leading-relaxed break-words whitespace-pre-wrap text-widget-text">
            {entry.text}
          </div>
        ) : null}
        <AttachmentList attachments={entry.attachments} downloadFile={downloadFile} alignEnd={false} />
      </div>
    </div>
  );
}

function AuthorMark({ name, ai, brandColor }: { name: string; ai: boolean; brandColor: string }) {
  if (ai) {
    return (
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full text-white" style={{ backgroundColor: brandColor }} aria-hidden="true">
        <Sparkles className="size-3.5" />
      </span>
    );
  }
  return (
    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-widget-text text-[10px] font-semibold text-white" aria-hidden="true">
      {initials(name)}
    </span>
  );
}

interface ComposerProps {
  brandColor: string;
  canAttachFiles: boolean;
  /** Resolves false when the message couldn't be sent. */
  onSend: (text: string) => Promise<boolean>;
  /** The draft has text in it, or is empty again. */
  onTypingChange: (typing: boolean) => void;
}

export function Composer({ brandColor, canAttachFiles, onSend, onTypingChange }: ComposerProps) {
  const { t } = useTranslation("widget");
  const [text, setText] = useState("");

  function change(next: string) {
    setText(next);
    onTypingChange(next.trim() !== "");
  }

  /** A message that couldn't be sent goes back in the composer, ahead of anything typed since. */
  function giveBack(unsent: string) {
    setText((current) => {
      if (current.trim() === "") {
        return unsent;
      }
      return `${unsent}\n${current}`;
    });
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    const trimmed = text.trim();
    if (trimmed === "") {
      return;
    }
    // The message shows in the transcript while it's on its way.
    setText("");
    const sent = await onSend(trimmed);
    if (!sent) {
      giveBack(trimmed);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends, Shift+Enter adds a new line: the convention in chat windows.
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void submit();
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex items-end gap-1.5 border-t border-widget-line px-2.5 py-2">
      {canAttachFiles ? (
        <button
          type="button"
          aria-label={t("form.attach")}
          className="flex size-8 shrink-0 items-center justify-center rounded-md text-widget-muted hover:bg-widget-sunken"
        >
          <Paperclip className="size-4" aria-hidden="true" />
        </button>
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
        className="max-h-24 min-h-8 flex-1 resize-none bg-transparent py-1.5 text-[13px] text-widget-text placeholder:text-widget-muted focus:outline-none focus-visible:shadow-none"
      />
      <button
        type="submit"
        aria-label={t("chat.send")}
        disabled={text.trim() === ""}
        className={cx("flex size-8 shrink-0 items-center justify-center rounded-full text-white transition-opacity", text.trim() === "" && "opacity-40")}
        style={{ backgroundColor: brandColor }}
      >
        <SendHorizontal className="size-4" aria-hidden="true" />
      </button>
    </form>
  );
}
