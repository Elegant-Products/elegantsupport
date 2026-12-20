import type { FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { BookOpen, History, MessageCircle, MessagesSquare, Search, Sparkles } from "lucide-react";
import type { WidgetArticleSummary, WidgetCustomerSettings } from "../../shared/types";
import { cx } from "../lib/cx";
import { WidgetButton } from "./widget-ui";

/** A question shorter than this can't be asked yet. */
const MIN_QUESTION_LENGTH = 3;

interface HomeStepProps {
  settings: WidgetCustomerSettings;
  brandColor: string;
  /** Articles for the question so far, or the most read ones; empty while suggestions are off. */
  suggestions: WidgetArticleSummary[];
  /** The latest suggestions couldn't load. */
  suggestionsFailed: boolean;
  /** Asking gets an AI answer; otherwise it opens the contact form. */
  canAnswer: boolean;
  question: string;
  onQuestionChange: (value: string) => void;
  onOpenArticle: (article: WidgetArticleSummary) => void;
  onAsk: () => void;
  onContact: () => void;
  teamOnline: boolean;
  onChat: () => void;
  /** Opens the visitor's past conversations; null in the settings preview, which has no visitor. */
  onHistory: (() => void) | null;
}

/** The first screen: ask a question (with matching articles), start a live chat, write to the team, or see past conversations. */
export function HomeStep(props: HomeStepProps) {
  const { settings, brandColor, suggestions, question, onQuestionChange, onOpenArticle, onAsk, onContact, teamOnline, onChat } = props;
  const { t } = useTranslation("widget");
  const hasQuestion = question.trim().length >= MIN_QUESTION_LENGTH;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (hasQuestion) {
      onAsk();
    }
  }

  return (
    <div className="flex flex-col gap-4 px-4 pt-4 pb-4">
      <form onSubmit={submit} className="flex flex-col gap-2 rounded-xl border border-widget-line bg-widget-bg p-3 shadow-sm">
        <label htmlFor="widget-question" className="text-[13px] font-medium">
          {t("home.questionLabel")}
        </label>
        <div className="flex items-center gap-2 rounded-lg border border-widget-line px-2.5">
          <Search className="size-4 shrink-0 text-widget-muted" aria-hidden="true" />
          <input
            id="widget-question"
            value={question}
            onChange={(event) => onQuestionChange(event.target.value)}
            placeholder={t("home.questionPlaceholder")}
            className="h-9 w-full bg-transparent text-[13px] placeholder:text-widget-muted focus:outline-none focus-visible:shadow-none"
          />
        </div>
        {hasQuestion ? (
          <WidgetButton type="submit" brandColor={brandColor} className="self-end">
            {props.canAnswer ? <Sparkles className="size-4" aria-hidden="true" /> : null}
            {props.canAnswer ? t("home.getAnswer") : t("home.continue")}
          </WidgetButton>
        ) : null}
      </form>

      {suggestions.length > 0 ? (
        <div className="flex flex-col gap-1">
          <p className="px-1 text-xs font-medium text-widget-muted">{hasQuestion ? t("home.matching") : t("home.popular")}</p>
          {suggestions.map((article) => (
            <button
              key={article.id}
              type="button"
              onClick={() => onOpenArticle(article)}
              className="flex items-center gap-2.5 rounded-lg px-2 py-2 text-left text-[13px] hover:bg-widget-sunken"
            >
              <BookOpen className="size-4 shrink-0 text-widget-muted" aria-hidden="true" />
              <span className="truncate">{article.title}</span>
            </button>
          ))}
        </div>
      ) : null}
      {props.suggestionsFailed ? <p className="px-1 text-xs text-widget-muted">{t("home.articlesFailed")}</p> : null}

      {settings.liveChat ? <ChatEntryCard brandColor={brandColor} teamOnline={teamOnline} onChat={onChat} /> : null}

      <button
        type="button"
        onClick={onContact}
        className="flex items-center justify-between rounded-xl border border-widget-line px-3 py-3 text-left text-[13px] hover:bg-widget-sunken"
      >
        <span className="flex flex-col">
          <span className="font-medium">{t("home.contactTitle")}</span>
          <span className="text-xs text-widget-muted">{t("home.contactBody")}</span>
        </span>
        <MessageCircle className="size-4 shrink-0" style={{ color: brandColor }} aria-hidden="true" />
      </button>

      {props.onHistory ? (
        <button
          type="button"
          onClick={props.onHistory}
          className="flex items-center justify-between rounded-xl border border-widget-line px-3 py-3 text-left text-[13px] hover:bg-widget-sunken"
        >
          <span className="flex flex-col">
            <span className="font-medium">{t("home.historyTitle")}</span>
            <span className="text-xs text-widget-muted">{t("home.historyBody")}</span>
          </span>
          <History className="size-4 shrink-0" style={{ color: brandColor }} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

function ChatEntryCard({ brandColor, teamOnline, onChat }: { brandColor: string; teamOnline: boolean; onChat: () => void }) {
  const { t } = useTranslation("widget");
  const statusText = teamOnline ? t("home.chatOnline") : t("home.chatAway");
  return (
    <button
      type="button"
      onClick={onChat}
      className="flex items-center justify-between gap-3 rounded-xl border border-widget-line px-3 py-3 text-left text-[13px] hover:bg-widget-sunken"
    >
      <span className="flex flex-col">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <span className={cx("size-2 rounded-full", teamOnline ? "bg-[var(--es-green)]" : "bg-widget-muted")} aria-hidden="true" />
          {t("home.chatTitle")}
        </span>
        <span className="text-xs text-widget-muted">{statusText}</span>
      </span>
      <MessagesSquare className="size-4 shrink-0" style={{ color: brandColor }} aria-hidden="true" />
    </button>
  );
}
