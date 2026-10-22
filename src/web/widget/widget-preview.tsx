import { useState } from "react";
import { useTranslation } from "react-i18next";
import { MessageCircle, X } from "lucide-react";
import type { KbArticle, SatisfactionSettings, WidgetSettings } from "../../shared/types";
import { cx } from "../lib/cx";
import { AnswerStep } from "./answer-step";
import { ArticleStep } from "./article-step";
import { DoneStep } from "./done-step";
import { FormStep } from "./form-step";
import { HomeStep } from "./home-step";
import { WidgetChat } from "./widget-chat";
import { WidgetPanel } from "./widget-panel";

/**
 * A working preview of the website widget: launcher → search with article
 * suggestions → AI answer → contact form → "We got your message".
 * In the settings preview nothing is sent anywhere; the demo against the
 * Worker passes `liveChat` and uses the real chat and AI answer.
 * Used on Settings → Website widget and at /dev/widget.
 */

type Step = "home" | "article" | "answer" | "form" | "sent" | "solved" | "chat";

interface WidgetPreviewProps {
  settings: WidgetSettings;
  /** Whether a chat's "Chat ended" screen asks for a rating, and how. */
  satisfaction: SatisfactionSettings;
  brandColor: string;
  workspaceName: string;
  /** The workspace's logo; null shows its initials. */
  logoUrl: string | null;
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
  /** Use the Worker's real widget API with this embed key, for the chat and the AI answer, instead of simulating them (the demo page against the Worker). */
  liveChat?: { embedKey: string };
}

export function WidgetPreview({
  settings,
  satisfaction,
  brandColor,
  workspaceName,
  logoUrl,
  helpCentreName,
  articles,
  startOpen = true,
  teamOnline = true,
  teammateName = "Sara Malik",
  awayUntil,
  liveChat,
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
        <WidgetPanel
          brandColor={brandColor}
          workspaceName={workspaceName}
          logoUrl={logoUrl}
          helpCentreName={helpCentreName}
          welcome={settings.welcomeMessage}
          awayUntil={awayUntil}
          onClose={() => setOpen(false)}
        >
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
              live={liveChat}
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
              satisfaction={satisfaction}
              teammateName={teammateName}
              live={liveChat}
              onBack={restart}
              onLeaveMessage={() => setStep("form")}
            />
          ) : null}
          {step === "sent" ? <DoneStep brandColor={brandColor} title={t("sent.title")} body={t("sent.body", { email: sentTo })} onBack={restart} /> : null}
          {step === "solved" ? <DoneStep brandColor={brandColor} title={t("solved.title")} body={t("solved.body")} onBack={restart} /> : null}
        </WidgetPanel>
      ) : null}
      <Launcher brandColor={brandColor} label={settings.launcherLabel} open={open} onToggle={() => setOpen((value) => !value)} />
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
