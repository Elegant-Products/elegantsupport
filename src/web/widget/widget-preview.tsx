import { useState } from "react";
import { useTranslation } from "react-i18next";
import { MessageCircle, X } from "lucide-react";
import type { KbArticle, WidgetSettings } from "../../shared/types";
import { cx } from "../lib/cx";
import { AnswerStep } from "./answer-step";
import { ArticleStep } from "./article-step";
import { DoneStep } from "./done-step";
import { FormStep } from "./form-step";
import { HomeStep } from "./home-step";
import { WidgetChat } from "./widget-chat";
import { AwayNotice } from "./away-notice";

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
  /** When the team opens again, while it is outside business hours; null while it is open. */
  awayUntil: Date | null;
}

export function WidgetPreview({
  settings,
  brandColor,
  helpCentreName,
  articles,
  startOpen = true,
  teamOnline = true,
  teammateName = "Sara Malik",
  awayUntil,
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
    <div className={cx("flex max-w-full flex-col gap-3", placeOnLeft ? "items-start" : "items-end")}>
      {open ? (
        <div className="flex h-[520px] w-[360px] max-w-full flex-col overflow-hidden rounded-2xl border border-widget-line bg-widget-bg text-widget-text shadow-menu">
          <PanelHeader
            brandColor={brandColor}
            helpCentreName={helpCentreName}
            welcome={settings.welcomeMessage}
            awayUntil={awayUntil}
            onClose={() => setOpen(false)}
          />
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

interface PanelHeaderProps {
  brandColor: string;
  helpCentreName: string;
  welcome: string;
  awayUntil: Date | null;
  onClose: () => void;
}

function PanelHeader({ brandColor, helpCentreName, welcome, awayUntil, onClose }: PanelHeaderProps) {
  const { t } = useTranslation("widget");
  return (
    <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-6 text-white" style={{ backgroundColor: brandColor }}>
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-xs font-medium opacity-85">{helpCentreName}</p>
        <p className="text-[15px] leading-snug font-semibold">{welcome}</p>
        {awayUntil ? <AwayNotice opensAt={awayUntil} /> : null}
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
