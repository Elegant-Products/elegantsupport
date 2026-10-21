import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, BookOpen, CheckCircle2, MessageCircle, MessagesSquare, Paperclip, Search, ShieldCheck, Sparkles, X } from "lucide-react";
import type { KbArticle, WidgetSettings } from "../../shared/types";
import { cx } from "../lib/cx";
import { isValidEmail } from "../lib/validation";
import { WidgetButton, WidgetInput, WidgetTextarea } from "./widget-ui";
import { WidgetChat } from "./widget-chat";

/**
 * A working preview of the website widget: launcher → search with article
 * suggestions → AI answer → contact form → "We got your message".
 * Nothing is sent anywhere; it shows customers' experience before the
 * backend exists. Used on Settings → Website widget and at /dev/widget.
 */

type Step = "home" | "article" | "answer" | "form" | "sent" | "solved" | "chat";

interface WidgetPreviewProps {
  settings: WidgetSettings;
  brandColor: string;
  helpCentreName: string;
  articles: KbArticle[];
  /** Start with the panel open (the settings page) or closed (the demo page). */
  startOpen?: boolean;
  /** Whether anyone on the team is online, for the chat option. */
  teamOnline?: boolean;
  /** The teammate who joins chats in the preview. */
  teammateName?: string;
}

export function WidgetPreview({
  settings,
  brandColor,
  helpCentreName,
  articles,
  startOpen = true,
  teamOnline = true,
  teammateName = "Sara Malik",
}: WidgetPreviewProps) {
  const { t } = useTranslation("widget");
  const [open, setOpen] = useState(startOpen);
  const [step, setStep] = useState<Step>("home");
  const [question, setQuestion] = useState("");
  const [chosenArticle, setChosenArticle] = useState<KbArticle | null>(null);
  const [sentTo, setSentTo] = useState("");

  const publishedArticles = articles.filter((article) => article.status === "published");
  const placeOnLeft = settings.position === "left";

  function restart() {
    setStep("home");
    setQuestion("");
    setChosenArticle(null);
  }

  function ask() {
    if (settings.aiAnswers) {
      setStep("answer");
      return;
    }
    setStep("form");
  }

  return (
    <div className={cx("flex flex-col gap-3", placeOnLeft ? "items-start" : "items-end")}>
      {open ? (
        <div className="flex h-[520px] w-[360px] max-w-full flex-col overflow-hidden rounded-2xl border border-widget-line bg-widget-bg text-widget-text shadow-menu">
          <PanelHeader brandColor={brandColor} helpCentreName={helpCentreName} welcome={settings.welcomeMessage} onClose={() => setOpen(false)} />
          <div className="min-h-0 flex-1 overflow-y-auto">
            {step === "home" ? (
              <HomeStep
                settings={settings}
                brandColor={brandColor}
                articles={publishedArticles}
                question={question}
                onQuestionChange={setQuestion}
                onOpenArticle={(article) => {
                  setChosenArticle(article);
                  setStep("article");
                }}
                onAsk={ask}
                onContact={() => setStep("form")}
                teamOnline={teamOnline}
                onChat={() => setStep("chat")}
              />
            ) : null}
            {step === "article" && chosenArticle ? (
              <ArticleStep article={chosenArticle} brandColor={brandColor} onBack={restart} onStillNeedHelp={() => setStep("form")} />
            ) : null}
            {step === "answer" ? (
              <AnswerStep
                question={question}
                articles={publishedArticles}
                brandColor={brandColor}
                onSolved={() => setStep("solved")}
                onStillNeedHelp={() => setStep("form")}
                onBack={restart}
              />
            ) : null}
            {step === "form" ? (
              <FormStep
                settings={settings}
                brandColor={brandColor}
                initialMessage={question}
                onBack={restart}
                onSent={(email) => {
                  setSentTo(email);
                  setStep("sent");
                }}
              />
            ) : null}
            {step === "chat" ? (
              <WidgetChat
                brandColor={brandColor}
                teamOnline={teamOnline}
                aiFirstResponder={settings.aiFirstResponder}
                emailRule={settings.chatEmail}
                teammateName={teammateName}
                onBack={restart}
                onLeaveMessage={() => setStep("form")}
              />
            ) : null}
            {step === "sent" ? <DoneStep brandColor={brandColor} title={t("sent.title")} body={t("sent.body", { email: sentTo })} onBack={restart} /> : null}
            {step === "solved" ? <DoneStep brandColor={brandColor} title={t("solved.title")} body={t("solved.body")} onBack={restart} /> : null}
          </div>
        </div>
      ) : null}
      <Launcher brandColor={brandColor} label={settings.launcherLabel} open={open} onToggle={() => setOpen((value) => !value)} />
    </div>
  );
}

function PanelHeader({ brandColor, helpCentreName, welcome, onClose }: { brandColor: string; helpCentreName: string; welcome: string; onClose: () => void }) {
  const { t } = useTranslation("widget");
  return (
    <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-6 text-white" style={{ backgroundColor: brandColor }}>
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-xs font-medium opacity-85">{helpCentreName}</p>
        <p className="text-[15px] leading-snug font-semibold">{welcome}</p>
      </div>
      <button type="button" onClick={onClose} aria-label={t("close")} className="flex size-7 shrink-0 items-center justify-center rounded-md hover:bg-white/15">
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

function Launcher({ brandColor, label, open, onToggle }: { brandColor: string; label: string; open: boolean; onToggle: () => void }) {
  const { t } = useTranslation("widget");
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-label={open ? t("close") : label}
      style={{ backgroundColor: brandColor }}
      className="inline-flex h-12 items-center gap-2 rounded-full px-5 text-sm font-medium text-white shadow-menu transition-transform hover:scale-[1.03]"
    >
      {open ? <X className="size-5" aria-hidden="true" /> : <MessageCircle className="size-5" aria-hidden="true" />}
      {open ? null : <span>{label}</span>}
    </button>
  );
}

interface HomeStepProps {
  settings: WidgetSettings;
  brandColor: string;
  articles: KbArticle[];
  question: string;
  onQuestionChange: (value: string) => void;
  onOpenArticle: (article: KbArticle) => void;
  onAsk: () => void;
  onContact: () => void;
  teamOnline: boolean;
  onChat: () => void;
}

function HomeStep({ settings, brandColor, articles, question, onQuestionChange, onOpenArticle, onAsk, onContact, teamOnline, onChat }: HomeStepProps) {
  const { t } = useTranslation("widget");
  const suggestions = settings.articleSuggestions ? matchArticles(articles, question) : [];
  const hasQuestion = question.trim().length >= 3;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (hasQuestion) {
      onAsk();
    }
  }

  return (
    <div className="-mt-3 flex flex-col gap-4 px-4 pb-4">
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
            {settings.aiAnswers ? <Sparkles className="size-4" aria-hidden="true" /> : null}
            {settings.aiAnswers ? t("home.getAnswer") : t("home.continue")}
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

/** Up to 4 articles whose title or body share a word with the question; the most viewed when there's no question yet. */
function matchArticles(articles: KbArticle[], question: string): KbArticle[] {
  const words = question
    .toLowerCase()
    .split(/\W+/)
    .filter((word) => word.length > 2);
  if (words.length === 0) {
    return [...articles].sort((a, b) => b.views - a.views).slice(0, 3);
  }
  const matches: KbArticle[] = [];
  for (const article of articles) {
    const text = `${article.title} ${article.body}`.toLowerCase();
    if (words.some((word) => text.includes(word))) {
      matches.push(article);
    }
  }
  return matches.slice(0, 4);
}

function BackRow({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation("widget");
  return (
    <button type="button" onClick={onBack} className="inline-flex w-fit items-center gap-1 text-xs font-medium text-widget-muted hover:text-widget-text">
      <ArrowLeft className="size-3.5" aria-hidden="true" />
      {t("back")}
    </button>
  );
}

function ArticleStep({
  article,
  brandColor,
  onBack,
  onStillNeedHelp,
}: {
  article: KbArticle;
  brandColor: string;
  onBack: () => void;
  onStillNeedHelp: () => void;
}) {
  const { t } = useTranslation("widget");
  return (
    <div className="flex flex-col gap-3 p-4">
      <BackRow onBack={onBack} />
      <h3 className="text-[15px] font-semibold text-widget-text">{article.title}</h3>
      <PlainMarkdown text={article.body} />
      <div className="mt-2 flex flex-col gap-2 border-t border-widget-line pt-3">
        <p className="text-xs text-widget-muted">{t("article.stillNeedHelp")}</p>
        <WidgetButton brandColor={brandColor} variant="plain" className="self-start px-0" onClick={onStillNeedHelp}>
          {t("article.contact")}
        </WidgetButton>
      </div>
    </div>
  );
}

/** Article text without Markdown symbols, for the small preview panel. */
function PlainMarkdown({ text }: { text: string }) {
  const paragraphs = text
    .replace(/\*\*|`|#+ /g, "")
    .split(/\n{2,}/)
    .filter((paragraph) => paragraph.trim() !== "");
  return (
    <div className="flex flex-col gap-2 text-[13px] leading-relaxed text-widget-text">
      {paragraphs.map((paragraph, index) => (
        <p key={index} className="whitespace-pre-line">
          {paragraph}
        </p>
      ))}
    </div>
  );
}

interface AnswerStepProps {
  question: string;
  articles: KbArticle[];
  brandColor: string;
  onSolved: () => void;
  onStillNeedHelp: () => void;
  onBack: () => void;
}

/** The AI teammate's answer, with the articles it used. In the preview the answer comes from the best-matching article. */
function AnswerStep({ question, articles, brandColor, onSolved, onStillNeedHelp, onBack }: AnswerStepProps) {
  const { t } = useTranslation("widget");
  const sources = matchArticles(articles, question).slice(0, 2);
  const firstSource = sources[0];

  return (
    <div className="flex flex-col gap-3 p-4">
      <BackRow onBack={onBack} />
      <div className="self-end rounded-2xl rounded-br-md bg-widget-sunken px-3 py-2 text-[13px]">{question}</div>
      <div className="flex flex-col gap-2 rounded-2xl rounded-bl-md border border-widget-line px-3 py-2.5 text-[13px] leading-relaxed">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium" style={{ color: brandColor }}>
          <Sparkles className="size-3.5" aria-hidden="true" />
          {t("answer.from")}
        </span>
        <p>{firstSource ? summarise(firstSource.body) : t("answer.noMatch")}</p>
        {sources.length > 0 ? (
          <div className="flex flex-col gap-1 border-t border-widget-line pt-2">
            <span className="text-xs text-widget-muted">{t("answer.sources")}</span>
            {sources.map((article) => (
              <span key={article.id} className="inline-flex items-center gap-1.5 text-xs" style={{ color: brandColor }}>
                <BookOpen className="size-3.5" aria-hidden="true" />
                {article.title}
              </span>
            ))}
          </div>
        ) : null}
      </div>
      <p className="text-xs text-widget-muted">{t("answer.helpful")}</p>
      <div className="flex gap-2">
        <WidgetButton brandColor={brandColor} onClick={onSolved}>
          {t("answer.yes")}
        </WidgetButton>
        <WidgetButton brandColor={brandColor} variant="plain" onClick={onStillNeedHelp}>
          {t("answer.no")}
        </WidgetButton>
      </div>
    </div>
  );
}

/** The first two sentences of an article, without Markdown symbols. */
function summarise(body: string): string {
  const plain = body
    .replace(/\*\*|`|#+ /g, "")
    .replace(/\s+/g, " ")
    .trim();
  const sentences = plain.match(/[^.!?]+[.!?]/g) ?? [plain];
  return sentences.slice(0, 2).join(" ").trim();
}

interface FormStepProps {
  settings: WidgetSettings;
  brandColor: string;
  initialMessage: string;
  onBack: () => void;
  onSent: (email: string) => void;
}

interface FormErrors {
  name?: string;
  email?: string;
  subject?: string;
  message?: string;
}

function FormStep({ settings, brandColor, initialMessage, onBack, onSent }: FormStepProps) {
  const { t } = useTranslation("widget");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState(initialMessage);
  const [errors, setErrors] = useState<FormErrors>({});

  function validate(): FormErrors {
    const found: FormErrors = {};
    if (settings.nameField === "required" && name.trim() === "") {
      found.name = t("form.errors.name");
    }
    if (!isValidEmail(email)) {
      found.email = t("form.errors.email");
    }
    if (settings.subjectField === "required" && subject.trim() === "") {
      found.subject = t("form.errors.subject");
    }
    if (message.trim() === "") {
      found.message = t("form.errors.message");
    }
    return found;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length === 0) {
      onSent(email.trim());
    }
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-3 p-4">
      <BackRow onBack={onBack} />
      <p className="text-[15px] font-semibold">{t("form.title")}</p>
      {settings.nameField !== "hidden" ? (
        <WidgetInput
          label={t("form.name")}
          required={settings.nameField === "required"}
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={errors.name}
        />
      ) : null}
      <WidgetInput label={t("form.email")} type="email" required value={email} onChange={(event) => setEmail(event.target.value)} error={errors.email} />
      {settings.subjectField !== "hidden" ? (
        <WidgetInput
          label={t("form.subject")}
          required={settings.subjectField === "required"}
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
          error={errors.subject}
        />
      ) : null}
      <WidgetTextarea label={t("form.message")} required value={message} onChange={(event) => setMessage(event.target.value)} error={errors.message} />
      {settings.attachments ? (
        <button type="button" className="inline-flex w-fit items-center gap-1.5 text-xs font-medium text-widget-muted hover:text-widget-text">
          <Paperclip className="size-3.5" aria-hidden="true" />
          {t("form.attach")}
        </button>
      ) : null}
      {settings.spamProtection ? (
        <p className="inline-flex items-center gap-1.5 text-[11px] text-widget-muted">
          <ShieldCheck className="size-3.5" aria-hidden="true" />
          {t("form.protected")}
        </p>
      ) : null}
      <WidgetButton type="submit" brandColor={brandColor}>
        {t("form.send")}
      </WidgetButton>
    </form>
  );
}

function DoneStep({ brandColor, title, body, onBack }: { brandColor: string; title: string; body: string; onBack: () => void }) {
  const { t } = useTranslation("widget");
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <CheckCircle2 className="size-10" style={{ color: brandColor }} aria-hidden="true" />
      <p className="text-[15px] font-semibold">{title}</p>
      <p className="text-[13px] text-widget-muted">{body}</p>
      <WidgetButton brandColor={brandColor} variant="plain" onClick={onBack}>
        {t("done.back")}
      </WidgetButton>
    </div>
  );
}
