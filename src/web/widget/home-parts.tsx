import type { FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { BookOpen, ChevronRight, Mail, MessageCircle, Search, Sparkles } from "lucide-react";
import { cx } from "../lib/cx";
import type { HomeActions } from "./home-actions";
import { WidgetButton } from "./widget-ui";

/** The pieces both layouts' first screens are made of: the question box, the articles, and starting a chat or a message. */

/** A question shorter than this can't be asked yet. */
const MIN_QUESTION_LENGTH = 3;

function isQuestion(text: string): boolean {
  return text.trim().length >= MIN_QUESTION_LENGTH;
}

/** Type a question: matching articles show below it, and asking gets an AI answer or the contact form. */
export function QuestionForm({ actions }: { actions: HomeActions }) {
  const { t } = useTranslation("widget");
  const canAsk = isQuestion(actions.question);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (canAsk) {
      actions.onAsk();
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <label htmlFor="widget-question" className="sr-only">
        {t("home.questionLabel")}
      </label>
      <div className="flex items-center gap-2.5 rounded-[10px] border border-widget-field px-3 focus-within:border-widget-muted">
        <Search className="size-4 shrink-0 text-widget-muted" aria-hidden="true" />
        <input
          id="widget-question"
          value={actions.question}
          onChange={(event) => actions.onQuestionChange(event.target.value)}
          placeholder={t("home.questionPlaceholder")}
          className="h-[42px] w-full bg-transparent text-[14px] placeholder:text-widget-muted focus:outline-none focus-visible:shadow-none"
        />
      </div>
      {canAsk ? (
        <WidgetButton type="submit" brandColor={actions.brandColor} className="self-end">
          {actions.canAnswer ? <Sparkles className="size-4" aria-hidden="true" /> : null}
          {actions.canAnswer ? t("home.getAnswer") : t("home.continue")}
        </WidgetButton>
      ) : null}
    </form>
  );
}

/** Articles for the question so far, or the most read ones, which need no heading, before there is one. */
export function SuggestedArticles({ actions }: { actions: HomeActions }) {
  const { t } = useTranslation("widget");
  const { articles, failed } = actions.suggestions;
  if (failed) {
    return <p className="px-1 text-[13px] text-widget-muted">{t("home.articlesFailed")}</p>;
  }
  if (articles.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-col">
      {isQuestion(actions.question) ? <p className="px-2 pb-1 text-[13px] font-medium text-widget-muted">{t("home.matching")}</p> : null}
      {articles.map((article) => (
        <button
          key={article.id}
          type="button"
          onClick={() => actions.onOpenArticle(article)}
          className="flex items-center gap-3 rounded-lg px-2 py-2.5 text-left text-[14px] hover:bg-widget-sunken"
        >
          <BookOpen className="size-[18px] shrink-0 text-widget-muted" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">{article.title}</span>
          <ChevronRight className="size-4 shrink-0 text-widget-muted" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

/** "Chat" and "Email" side by side; only "Email", as wide as the widget, without live chat. An open chat has its own card, so "Chat" goes. */
export function ContactButtons({ actions }: { actions: HomeActions }) {
  const { t } = useTranslation("widget");
  const offersChat = actions.liveChat && !actions.chat.started;
  const buttonClass =
    "flex flex-1 items-center justify-center gap-2 rounded-[10px] border border-widget-line p-3 text-[14px] font-semibold hover:bg-widget-sunken";
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2.5">
        {offersChat ? (
          <button type="button" onClick={actions.chat.show} className={buttonClass}>
            <MessageCircle className="size-[18px] shrink-0" style={{ color: actions.brandColor }} aria-hidden="true" />
            {t("home.chatTitle")}
          </button>
        ) : null}
        <button type="button" onClick={actions.onContact} className={buttonClass}>
          <Mail className="size-[18px] shrink-0" style={{ color: actions.brandColor }} aria-hidden="true" />
          {t("home.emailUs")}
        </button>
      </div>
      {offersChat ? <TeamStatus teamOnline={actions.teamOnline} /> : null}
    </div>
  );
}

function TeamStatus({ teamOnline }: { teamOnline: boolean }) {
  const { t } = useTranslation("widget");
  return (
    <p className="flex items-start gap-1.5 px-1 text-[13px] text-widget-muted">
      <span className="flex h-[1lh] items-center">
        <TeamDot teamOnline={teamOnline} />
      </span>
      {teamOnline ? t("home.chatOnline") : t("home.chatAway")}
    </p>
  );
}

/** Green while someone who answers chats is online. The words beside it say the same. */
export function TeamDot({ teamOnline }: { teamOnline: boolean }) {
  return <span className={cx("size-2 shrink-0 rounded-full", teamOnline ? "bg-[var(--es-green)]" : "bg-widget-muted")} aria-hidden="true" />;
}
