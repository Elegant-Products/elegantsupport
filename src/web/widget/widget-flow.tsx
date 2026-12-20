import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Id, WidgetArticleSummary, WidgetChatSession, WidgetCustomerSettings, WidgetRatingSettings } from "../../shared/types";
import { AnswerStep } from "./answer-step";
import { ArticleStep } from "./article-step";
import { ConversationStep } from "./conversation-step";
import { DoneStep } from "./done-step";
import { focusStart } from "./focus";
import { FormStep } from "./form-step";
import { HistoryStep } from "./history-step";
import { HomeStep } from "./home-step";
import { useArticleSuggestions } from "./use-widget-content";
import { WidgetChat } from "./widget-chat";
import type { WidgetSource } from "./widget-source";

/**
 * The widget's steps inside its panel: home with article suggestions → an article,
 * or the AI answer → the contact form → "We got your message"; or live chat → "Chat
 * ended" with the rating; or the visitor's past conversations → one of them, where a
 * still-open chat is picked up in the chat screen. The dashboard's preview and widget.js
 * both show exactly this; only the source behind it differs (widget-source.ts).
 */

type Step = "home" | "article" | "answer" | "form" | "sent" | "solved" | "chat" | "history" | "conversation";

interface WidgetFlowProps {
  settings: WidgetCustomerSettings;
  /** How a chat's "Chat ended" screen asks for a rating; null when ratings are off. */
  rating: WidgetRatingSettings | null;
  brandColor: string;
  source: WidgetSource;
  /** Whether anyone on the team is online, for the chat option. */
  teamOnline: boolean;
}

export function WidgetFlow({ settings, rating, brandColor, source, teamOnline }: WidgetFlowProps) {
  const { t } = useTranslation("widget");
  const [step, setStep] = useState<Step>("home");
  const [question, setQuestion] = useState("");
  const [chosenArticle, setChosenArticle] = useState<WidgetArticleSummary | null>(null);
  const [sentTo, setSentTo] = useState("");
  const [openConversationId, setOpenConversationId] = useState<Id | null>(null);
  const [resumedChat, setResumedChat] = useState<WidgetChatSession | null>(null);
  const suggestions = useArticleSuggestions(source, question, settings.articleSuggestions);
  const canAnswer = settings.aiAnswers;
  const stepsRef = useRef<HTMLDivElement>(null);
  const firstStep = useRef(true);

  // A new step replaces the one that had focus: start keyboard users at its first field or button.
  useEffect(() => {
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    if (stepsRef.current) {
      focusStart(stepsRef.current);
    }
  }, [step]);

  function restart() {
    setStep("home");
    setQuestion("");
    setChosenArticle(null);
    setOpenConversationId(null);
    setResumedChat(null);
  }

  function startChat() {
    setResumedChat(null);
    setStep("chat");
  }

  function openConversation(conversationId: Id) {
    setOpenConversationId(conversationId);
    setStep("conversation");
  }

  function continueChat(session: WidgetChatSession) {
    setResumedChat(session);
    setStep("chat");
  }

  let showHistory: (() => void) | null = null;
  if (source.history) {
    showHistory = () => setStep("history");
  }

  function ask() {
    if (canAnswer) {
      setStep("answer");
      return;
    }
    setStep("form");
  }

  function openArticle(article: WidgetArticleSummary) {
    setChosenArticle(article);
    setStep("article");
  }

  function showSent(email: string) {
    setSentTo(email);
    setStep("sent");
  }

  return (
    <div ref={stepsRef} className="contents">
      {step === "home" ? (
        <HomeStep
          settings={settings}
          brandColor={brandColor}
          suggestions={suggestions.articles}
          suggestionsFailed={suggestions.failed}
          canAnswer={canAnswer}
          question={question}
          onQuestionChange={setQuestion}
          onOpenArticle={openArticle}
          onAsk={ask}
          onContact={() => setStep("form")}
          teamOnline={teamOnline}
          onChat={startChat}
          onHistory={showHistory}
        />
      ) : null}
      {step === "article" && chosenArticle ? (
        <ArticleStep article={chosenArticle} source={source} brandColor={brandColor} onBack={restart} onStillNeedHelp={() => setStep("form")} />
      ) : null}
      {step === "answer" ? (
        <AnswerStep
          question={question}
          answer={source.answer}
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
          canAttachFiles={source.canAttachFiles}
          turnstileFrameUrl={source.turnstileFrameUrl}
          onSend={source.sendMessage}
          onBack={restart}
          onSent={showSent}
        />
      ) : null}
      {step === "chat" ? (
        <WidgetChat
          brandColor={brandColor}
          teamOnline={teamOnline}
          aiFirstResponder={settings.aiFirstResponder}
          emailRule={settings.chatEmail}
          rating={rating}
          mode={source.chat}
          filesAllowed={settings.attachments}
          onBack={restart}
          onLeaveMessage={() => setStep("form")}
          resume={resumedChat}
        />
      ) : null}
      {step === "history" && source.history ? <HistoryStep live={source.history} brandColor={brandColor} onBack={restart} onOpen={openConversation} /> : null}
      {step === "conversation" && source.history && openConversationId ? (
        <ConversationStep
          live={source.history}
          conversationId={openConversationId}
          brandColor={brandColor}
          onBack={() => setStep("history")}
          onContinueChat={continueChat}
          filesAllowed={settings.attachments}
        />
      ) : null}
      {step === "sent" ? <DoneStep brandColor={brandColor} title={t("sent.title")} body={t("sent.body", { email: sentTo })} onBack={restart} /> : null}
      {step === "solved" ? <DoneStep brandColor={brandColor} title={t("solved.title")} body={t("solved.body")} onBack={restart} /> : null}
    </div>
  );
}
