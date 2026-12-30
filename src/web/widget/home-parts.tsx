import type { FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { BookOpen, ChevronRight, MessageCircle, Search, Sparkles } from "lucide-react";
import type { WidgetArticleSummary } from "../../shared/types";
import { cx } from "../lib/cx";
import type { HomeActions } from "./home-actions";
import { WidgetButton } from "./widget-ui";

/** The pieces both layouts' first screens are made of: the question box, the articles, and writing to the team. */

/** A question shorter than this can't be asked yet. */
const MIN_QUESTION_LENGTH = 3;

export function isQuestion(text: string): boolean {
  return text.trim().length >= MIN_QUESTION_LENGTH;
}

/** A tab's name, over what it shows. */
export function TabTitle({ title }: { title: string }) {
  return <p className="text-[18px] leading-[1.3] font-bold">{title}</p>;
}

/** Type a question: matching articles show below it, and asking gets an AI answer or the form. */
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

/** Articles for the question so far, or the most read ones before there is one. */
export function SuggestedArticles({ actions }: { actions: HomeActions }) {
  const { t } = useTranslation("widget");
  const { articles, failed, question } = actions.suggestions;
  if (failed) {
    return <p className="text-[13px] text-widget-muted">{t("home.articlesFailed")}</p>;
  }
  if (articles.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-col">
      <p className="px-2 pb-1 text-[13px] font-medium text-widget-muted">{isQuestion(question) ? t("home.matching") : t("home.popular")}</p>
      {articles.map((article) => (
        <ArticleRow key={article.id} article={article} actions={actions} />
      ))}
    </div>
  );
}

/** An article's title in a list. Highlighted while it is open beside the list. */
export function ArticleRow({ article, actions }: { article: WidgetArticleSummary; actions: HomeActions }) {
  const { openItem } = actions;
  const isOpen = openItem?.kind === "article" && openItem.id === article.id;
  return (
    <button
      type="button"
      onClick={() => actions.onOpenArticle(article)}
      aria-current={isOpen ? "true" : undefined}
      className={cx("flex items-center gap-3 rounded-lg px-2 py-2.5 text-left text-[14px] hover:bg-widget-sunken", isOpen && "bg-widget-sunken font-semibold")}
    >
      <BookOpen className="size-[18px] shrink-0 text-widget-muted" aria-hidden="true" />
      <span className="line-clamp-2 min-w-0 flex-1">{article.title}</span>
      <ChevronRight className="size-4 shrink-0 text-widget-muted" aria-hidden="true" />
    </button>
  );
}

/** The way to reach the team. An open chat has its own card, so beside it the button starts another conversation. */
export function ContactButton({ actions }: { actions: HomeActions }) {
  const { t } = useTranslation("widget");
  const { started } = actions.chat;
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={started ? actions.onNewConversation : actions.onContact}
        className="flex items-center justify-center gap-2 rounded-[10px] border border-widget-line p-3 text-[14px] font-semibold hover:bg-widget-sunken"
      >
        <MessageCircle className="size-[18px] shrink-0" style={{ color: actions.brandColor }} aria-hidden="true" />
        {started ? t("home.newConversation") : t("home.contactTitle")}
      </button>
      {started ? null : <ReplyTime liveChat={actions.liveChat} teamOnline={actions.teamOnline} />}
    </div>
  );
}

/** When and where the reply comes: here within minutes, or by email. */
export function ReplyTime({ liveChat, teamOnline }: { liveChat: boolean; teamOnline: boolean }) {
  const { t } = useTranslation("widget");
  if (!liveChat) {
    return <p className="text-[13px] text-widget-muted">{t("home.contactBody")}</p>;
  }
  return (
    <p className="flex items-start gap-1.5 text-[13px] text-widget-muted">
      <span className="flex h-[1lh] items-center">
        <TeamDot teamOnline={teamOnline} />
      </span>
      {teamOnline ? t("home.online") : t("home.away")}
    </p>
  );
}

/** Green while someone who answers chats is online. The words beside it say the same. */
export function TeamDot({ teamOnline }: { teamOnline: boolean }) {
  return <span className={cx("size-2 shrink-0 rounded-full", teamOnline ? "bg-[var(--es-green)]" : "bg-widget-muted")} aria-hidden="true" />;
}
