import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { Paperclip, SendHorizontal, Sparkles } from "lucide-react";
import type { SatisfactionSettings, WidgetFieldRule } from "../../shared/types";
import { cx } from "../lib/cx";
import { initials } from "../lib/format";
import { AwayState, DetailsStep } from "./chat-steps";
import { DoneStep } from "./done-step";
import { RatingRequest } from "./rating-request";
import { useSimulatedChat, type ChatEntry } from "./use-simulated-chat";
import { WidgetBackButton } from "./widget-ui";

/**
 * Live chat inside the widget, customer side. In the preview the replies are
 * simulated (see useSimulatedChat).
 */

type ChatStage = "details" | "chatting" | "ended";

interface WidgetChatProps {
  brandColor: string;
  teamOnline: boolean;
  aiFirstResponder: boolean;
  emailRule: Exclude<WidgetFieldRule, "hidden">;
  /** Whether and how the "Chat ended" screen asks for a rating. */
  satisfaction: SatisfactionSettings;
  /** The teammate who joins in the preview. */
  teammateName: string;
  onBack: () => void;
  /** When the team is away, the chat becomes a message we answer by email. */
  onLeaveMessage: () => void;
}

export function WidgetChat({ brandColor, teamOnline, aiFirstResponder, emailRule, satisfaction, teammateName, onBack, onLeaveMessage }: WidgetChatProps) {
  const { t } = useTranslation("widget");
  const [stage, setStage] = useState<ChatStage>(emailRule === "required" ? "details" : "chatting");
  const { entries, typingAuthor, send } = useSimulatedChat({ aiFirstResponder, teammateName });

  if (!teamOnline) {
    return <AwayState brandColor={brandColor} onBack={onBack} onLeaveMessage={onLeaveMessage} />;
  }
  if (stage === "details") {
    return <DetailsStep brandColor={brandColor} onBack={onBack} onStart={() => setStage("chatting")} />;
  }
  if (stage === "ended") {
    return (
      <DoneStep brandColor={brandColor} title={t("chat.endedTitle")} body={t("chat.endedBody")} onBack={onBack} showTick={false}>
        {satisfaction.enabled ? <RatingRequest brandColor={brandColor} settings={satisfaction} /> : null}
      </DoneStep>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-widget-line px-3 py-2">
        <WidgetBackButton onBack={onBack} />
        <button type="button" onClick={() => setStage("ended")} className="text-xs font-medium text-widget-muted hover:text-widget-text">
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
