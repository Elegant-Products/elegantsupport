import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Paperclip, SendHorizontal, Sparkles, ThumbsDown, ThumbsUp } from "lucide-react";
import type { WidgetFieldRule } from "../../shared/types";
import { cx } from "../lib/cx";
import { initials } from "../lib/format";
import { isValidEmail } from "../lib/validation";
import { WidgetButton, WidgetInput } from "./widget-ui";

/**
 * Live chat inside the widget, customer side. In the preview, replies are
 * simulated: the AI teammate answers first (when it's on), and a teammate
 * joins when the customer asks for a person or sends a second message.
 */

type ChatEntry =
  | { kind: "customer"; id: number; text: string }
  | { kind: "agent"; id: number; text: string; author: string; ai: boolean }
  | { kind: "event"; id: number; text: string };

type ChatStage = "details" | "chatting" | "rating" | "ended";

interface WidgetChatProps {
  brandColor: string;
  teamOnline: boolean;
  aiFirstResponder: boolean;
  emailRule: Exclude<WidgetFieldRule, "hidden">;
  /** The teammate who joins in the preview. */
  teammateName: string;
  onBack: () => void;
  /** When the team is away, the chat becomes a message we answer by email. */
  onLeaveMessage: () => void;
}

const AI_REPLY_DELAY_MS = 1200;
const TEAMMATE_REPLY_DELAY_MS = 2200;
const ASKS_FOR_A_PERSON = /\b(human|person|agent|someone|real|staff)\b/i;

export function WidgetChat({ brandColor, teamOnline, aiFirstResponder, emailRule, teammateName, onBack, onLeaveMessage }: WidgetChatProps) {
  const { t } = useTranslation("widget");
  const [stage, setStage] = useState<ChatStage>(emailRule === "required" ? "details" : "chatting");
  const [entries, setEntries] = useState<ChatEntry[]>(() => openingEntries());
  const [typingAuthor, setTypingAuthor] = useState<string | null>(null);
  const [teammateJoined, setTeammateJoined] = useState(false);
  const nextId = useRef(100);
  const timers = useRef<number[]>([]);

  function openingEntries(): ChatEntry[] {
    if (aiFirstResponder) {
      return [{ kind: "agent", id: 1, text: t("chat.aiGreeting"), author: t("chat.aiName"), ai: true }];
    }
    return [{ kind: "event", id: 1, text: t("chat.waiting") }];
  }

  // Stop pending simulated replies when the chat closes.
  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending) {
        window.clearTimeout(timer);
      }
    };
  }, []);

  function newId(): number {
    nextId.current += 1;
    return nextId.current;
  }

  function later(run: () => void, delay: number) {
    timers.current.push(window.setTimeout(run, delay));
  }

  function replyAs(author: string, ai: boolean, text: string, delay: number) {
    setTypingAuthor(author);
    later(() => {
      setTypingAuthor(null);
      setEntries((current) => [...current, { kind: "agent", id: newId(), text, author, ai }]);
    }, delay);
  }

  function bringInTeammate() {
    setTeammateJoined(true);
    setEntries((current) => [...current, { kind: "event", id: newId(), text: t("chat.joined", { name: teammateName }) }]);
    replyAs(teammateName, false, t("chat.teammateReply", { name: teammateName.split(" ")[0] }), TEAMMATE_REPLY_DELAY_MS);
  }

  function send(text: string) {
    const customerMessages = entries.filter((entry) => entry.kind === "customer").length;
    setEntries((current) => [...current, { kind: "customer", id: newId(), text }]);

    if (teammateJoined) {
      replyAs(teammateName, false, t("chat.teammateFollowUp"), TEAMMATE_REPLY_DELAY_MS);
      return;
    }
    const wantsPerson = ASKS_FOR_A_PERSON.test(text) || customerMessages >= 1;
    if (wantsPerson || !aiFirstResponder) {
      later(bringInTeammate, 600);
      return;
    }
    replyAs(t("chat.aiName"), true, t("chat.aiReply"), AI_REPLY_DELAY_MS);
  }

  if (!teamOnline) {
    return <AwayState brandColor={brandColor} onBack={onBack} onLeaveMessage={onLeaveMessage} />;
  }
  if (stage === "details") {
    return <DetailsStep brandColor={brandColor} onBack={onBack} onStart={() => setStage("chatting")} />;
  }
  if (stage === "rating") {
    return <RatingStep brandColor={brandColor} onRated={() => setStage("ended")} />;
  }
  if (stage === "ended") {
    return <EndedStep brandColor={brandColor} onBack={onBack} />;
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-widget-line px-3 py-2">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-xs font-medium text-widget-muted hover:text-widget-text">
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          {t("back")}
        </button>
        <button type="button" onClick={() => setStage("rating")} className="text-xs font-medium text-widget-muted hover:text-widget-text">
          {t("chat.end")}
        </button>
      </div>
      <Transcript entries={entries} brandColor={brandColor} typingAuthor={typingAuthor} />
      <Composer brandColor={brandColor} onSend={send} />
    </div>
  );
}

function Transcript({ entries, brandColor, typingAuthor }: { entries: ChatEntry[]; brandColor: string; typingAuthor: string | null }) {
  const { t } = useTranslation("widget");
  const endRef = useRef<HTMLDivElement>(null);

  // Follow the newest message.
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [entries.length, typingAuthor]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-3 py-3" aria-live="polite">
      {entries.map((entry) => (
        <ChatLine key={entry.id} entry={entry} brandColor={brandColor} />
      ))}
      {typingAuthor ? <p className="text-xs text-widget-muted">{t("chat.typing", { name: typingAuthor })}</p> : null}
      <div ref={endRef} />
    </div>
  );
}

function ChatLine({ entry, brandColor }: { entry: ChatEntry; brandColor: string }) {
  if (entry.kind === "event") {
    return <p className="text-center text-[11px] text-widget-muted">{entry.text}</p>;
  }
  if (entry.kind === "customer") {
    return (
      <div className="max-w-[80%] self-end rounded-2xl rounded-br-md px-3 py-2 text-[13px] leading-relaxed text-white" style={{ backgroundColor: brandColor }}>
        {entry.text}
      </div>
    );
  }
  return (
    <div className="flex max-w-[85%] items-end gap-2 self-start">
      <AuthorMark name={entry.author} ai={entry.ai} brandColor={brandColor} />
      <div className="flex flex-col gap-0.5">
        <span className="text-[11px] text-widget-muted">{entry.author}</span>
        <div className="rounded-2xl rounded-bl-md bg-widget-sunken px-3 py-2 text-[13px] leading-relaxed text-widget-text">{entry.text}</div>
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

function Composer({ brandColor, onSend }: { brandColor: string; onSend: (text: string) => void }) {
  const { t } = useTranslation("widget");
  const [text, setText] = useState("");

  function submit(event?: FormEvent) {
    event?.preventDefault();
    const trimmed = text.trim();
    if (trimmed === "") {
      return;
    }
    onSend(trimmed);
    setText("");
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends, Shift+Enter adds a new line: the convention in chat windows.
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  }

  return (
    <form onSubmit={submit} className="flex items-end gap-1.5 border-t border-widget-line px-2.5 py-2">
      <button
        type="button"
        aria-label={t("form.attach")}
        className="flex size-8 shrink-0 items-center justify-center rounded-md text-widget-muted hover:bg-widget-sunken"
      >
        <Paperclip className="size-4" aria-hidden="true" />
      </button>
      <label htmlFor="widget-chat-input" className="sr-only">
        {t("chat.inputLabel")}
      </label>
      <textarea
        id="widget-chat-input"
        rows={1}
        value={text}
        onChange={(event) => setText(event.target.value)}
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

function DetailsStep({ brandColor, onBack, onStart }: { brandColor: string; onBack: () => void; onStart: () => void }) {
  const { t } = useTranslation("widget");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!isValidEmail(email)) {
      setError(t("form.errors.email"));
      return;
    }
    onStart();
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-3 p-4">
      <button type="button" onClick={onBack} className="inline-flex w-fit items-center gap-1 text-xs font-medium text-widget-muted hover:text-widget-text">
        <ArrowLeft className="size-3.5" aria-hidden="true" />
        {t("back")}
      </button>
      <p className="text-[15px] font-semibold">{t("chat.detailsTitle")}</p>
      <p className="text-[13px] text-widget-muted">{t("chat.detailsBody")}</p>
      <WidgetInput label={t("form.email")} type="email" required value={email} onChange={(event) => setEmail(event.target.value)} error={error} />
      <WidgetButton type="submit" brandColor={brandColor}>
        {t("chat.start")}
      </WidgetButton>
    </form>
  );
}

function AwayState({ brandColor, onBack, onLeaveMessage }: { brandColor: string; onBack: () => void; onLeaveMessage: () => void }) {
  const { t } = useTranslation("widget");
  return (
    <div className="flex flex-col gap-3 p-4">
      <button type="button" onClick={onBack} className="inline-flex w-fit items-center gap-1 text-xs font-medium text-widget-muted hover:text-widget-text">
        <ArrowLeft className="size-3.5" aria-hidden="true" />
        {t("back")}
      </button>
      <p className="text-[15px] font-semibold">{t("chat.awayTitle")}</p>
      <p className="text-[13px] text-widget-muted">{t("chat.awayBody")}</p>
      <WidgetButton brandColor={brandColor} onClick={onLeaveMessage} className="self-start">
        {t("chat.leaveMessage")}
      </WidgetButton>
    </div>
  );
}

function RatingStep({ brandColor, onRated }: { brandColor: string; onRated: () => void }) {
  const { t } = useTranslation("widget");
  return (
    <div className="flex flex-col items-center gap-4 px-6 py-12 text-center">
      <p className="text-[15px] font-semibold">{t("chat.rateTitle")}</p>
      <div className="flex gap-3">
        <button
          type="button"
          onClick={onRated}
          aria-label={t("chat.rateGood")}
          className="flex size-12 items-center justify-center rounded-full border border-widget-line hover:bg-widget-sunken"
        >
          <ThumbsUp className="size-5" style={{ color: brandColor }} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onRated}
          aria-label={t("chat.rateBad")}
          className="flex size-12 items-center justify-center rounded-full border border-widget-line hover:bg-widget-sunken"
        >
          <ThumbsDown className="size-5 text-widget-muted" aria-hidden="true" />
        </button>
      </div>
      <button type="button" onClick={onRated} className="text-xs text-widget-muted hover:text-widget-text">
        {t("chat.skipRating")}
      </button>
    </div>
  );
}

function EndedStep({ brandColor, onBack }: { brandColor: string; onBack: () => void }) {
  const { t } = useTranslation("widget");
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <p className="text-[15px] font-semibold">{t("chat.endedTitle")}</p>
      <p className="text-[13px] text-widget-muted">{t("chat.endedBody")}</p>
      <WidgetButton brandColor={brandColor} variant="plain" onClick={onBack}>
        {t("done.back")}
      </WidgetButton>
    </div>
  );
}
