import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Id, WidgetArticleSummary, WidgetCustomerSettings, WidgetRatingSettings } from "../../shared/types";
import { AnswerStep } from "./answer-step";
import { ArticleStep } from "./article-step";
import { ConversationStep } from "./conversation-step";
import { DoneStep } from "./done-step";
import { focusStart, hasShownFocus } from "./focus";
import { FormStep } from "./form-step";
import { HistoryStep } from "./history-step";
import type { HomeActions } from "./home-actions";
import { HomeStep } from "./home-step";
import { HelpTab, HomeTab, MessagesTab } from "./tab-screens";
import type { HeldChat } from "./use-held-chat";
import { useArticleSuggestions } from "./use-widget-content";
import { readVisitorEmail } from "./visitor-memory";
import { WidgetChat } from "./widget-chat";
import type { WidgetBrand, WidgetFrame } from "./widget-header";
import { SimpleLayout, TabsLayout, type WidgetTab } from "./widget-layouts";
import type { WidgetSource } from "./widget-source";

/**
 * The widget's screens inside its panel. Both layouts share them: from the first screen
 * (or a tab) to an article, or the AI answer → the contact form → "We got your message";
 * or the visitor's past conversations → one of them. Live chat sits beside these screens
 * rather than among them, since it carries on while another one shows (use-held-chat.ts).
 * The dashboard's preview and widget.js both show exactly this; only the source behind it
 * differs (widget-source.ts).
 */

/** "start" is the simple layout's first screen, or the tabs layout's current tab. */
type Step = "start" | "article" | "answer" | "form" | "sent" | "solved" | "history" | "conversation";

interface WidgetFlowProps {
  brand: WidgetBrand;
  frame: WidgetFrame;
  /** Enlarged with tabs: the chat shows beside the other screens. */
  sideBySide: boolean;
  settings: WidgetCustomerSettings;
  /** How a chat's "Chat ended" screen asks for a rating; null when ratings are off. */
  rating: WidgetRatingSettings | null;
  source: WidgetSource;
  /** Whether anyone on the team is online, for the chat. */
  teamOnline: boolean;
  chat: HeldChat;
}

export function WidgetFlow({ brand, frame, sideBySide, settings, rating, source, teamOnline, chat }: WidgetFlowProps) {
  const { t } = useTranslation("widget");
  const [step, setStep] = useState<Step>("start");
  const [tab, setTab] = useState<WidgetTab>("home");
  const [question, setQuestion] = useState("");
  const [chosenArticle, setChosenArticle] = useState<WidgetArticleSummary | null>(null);
  const [sentTo, setSentTo] = useState("");
  const [openConversationId, setOpenConversationId] = useState<Id | null>(null);
  const suggestions = useArticleSuggestions(source, question, settings.articleSuggestions);
  const screenRef = useRef<HTMLDivElement>(null);
  const chatRef = useRef<HTMLDivElement>(null);
  const firstScreen = useRef(true);
  const hasTabs = settings.layout === "tabs";
  const { brandColor } = brand;
  const knownEmail = source.history ? readVisitorEmail(source.history.embedKey) : "";

  // A new screen replaces the one that had focus: start keyboard users at its first field or button.
  useEffect(() => {
    if (firstScreen.current) {
      firstScreen.current = false;
      return;
    }
    if (chat.shown && chatRef.current) {
      focusStart(chatRef.current);
      return;
    }
    if (screenRef.current && !hasShownFocus(screenRef.current)) {
      focusStart(screenRef.current);
    }
  }, [step, chat.shown]);

  function restart() {
    setStep("start");
    setQuestion("");
    setChosenArticle(null);
    setOpenConversationId(null);
  }

  function openTab(next: WidgetTab) {
    restart();
    setTab(next);
  }

  function openConversation(conversationId: Id) {
    setOpenConversationId(conversationId);
    setStep("conversation");
  }

  function openArticle(article: WidgetArticleSummary) {
    setChosenArticle(article);
    setStep("article");
  }

  function showForm() {
    chat.leave();
    setStep("form");
  }

  function showSent(email: string) {
    setSentTo(email);
    setStep("sent");
  }

  const actions: HomeActions = {
    brandColor,
    suggestions,
    canAnswer: settings.aiAnswers,
    question,
    onQuestionChange: setQuestion,
    onOpenArticle: openArticle,
    onAsk: () => setStep(settings.aiAnswers ? "answer" : "form"),
    onContact: showForm,
    liveChat: settings.liveChat,
    teamOnline,
    chat,
  };

  function startScreen(): ReactNode {
    if (!hasTabs) {
      return <HomeStep actions={actions} onHistory={source.history ? () => setStep("history") : null} />;
    }
    if (tab === "messages") {
      return <MessagesTab actions={actions} history={source.history} onOpenConversation={openConversation} />;
    }
    if (tab === "help") {
      return <HelpTab actions={actions} />;
    }
    return <HomeTab actions={actions} brand={brand} frame={sideBySide ? null : frame} />;
  }

  const screen = (
    <>
      {step === "start" ? startScreen() : null}
      {step === "article" && chosenArticle ? (
        <ArticleStep article={chosenArticle} source={source} brandColor={brandColor} onBack={restart} onStillNeedHelp={showForm} />
      ) : null}
      {step === "answer" ? (
        <AnswerStep
          question={question}
          answer={source.answer}
          brandColor={brandColor}
          onSolved={() => setStep("solved")}
          onStillNeedHelp={showForm}
          onBack={restart}
        />
      ) : null}
      {step === "form" ? (
        <FormStep
          settings={settings}
          brandColor={brandColor}
          initialMessage={question}
          knownEmail={knownEmail}
          canAttachFiles={source.canAttachFiles}
          turnstileFrameUrl={source.turnstileFrameUrl}
          onSend={source.sendMessage}
          onBack={restart}
          onSent={showSent}
        />
      ) : null}
      {step === "history" && source.history ? (
        <HistoryStep live={source.history} brandColor={brandColor} openChat={chat} onBack={restart} onOpen={openConversation} />
      ) : null}
      {step === "conversation" && source.history && openConversationId ? (
        <ConversationStep
          live={source.history}
          conversationId={openConversationId}
          brandColor={brandColor}
          onBack={() => setStep(hasTabs ? "start" : "history")}
          onContinueChat={(session) => {
            restart();
            chat.showResumed(session);
          }}
          filesAllowed={settings.attachments}
        />
      ) : null}
      {step === "sent" ? <DoneStep brandColor={brandColor} title={t("sent.title")} body={t("sent.body", { email: sentTo })} onBack={restart} /> : null}
      {step === "solved" ? <DoneStep brandColor={brandColor} title={t("solved.title")} body={t("solved.body")} onBack={restart} /> : null}
    </>
  );

  let chatScreen: ReactNode = null;
  if (chat.screen) {
    chatScreen = (
      <WidgetChat
        key={chat.screen.key}
        brandColor={brandColor}
        teamOnline={teamOnline}
        aiFirstResponder={settings.aiFirstResponder}
        emailRule={settings.chatEmail}
        knownEmail={knownEmail}
        rating={rating}
        mode={source.chat}
        filesAllowed={settings.attachments}
        // Beside the other screens there is nothing to go back to.
        onBack={sideBySide ? null : chat.leave}
        onFinish={chat.finish}
        onLeaveMessage={showForm}
        resume={chat.screen.resume}
        started={chat.started}
        onProgress={chat.onProgress}
      />
    );
  }

  const shared = { brand, frame, chat, screen, chatScreen, screenRef, chatRef };
  if (!hasTabs) {
    return <SimpleLayout {...shared} />;
  }
  return <TabsLayout {...shared} currentTab={step === "start" ? tab : null} onTab={openTab} sideBySide={sideBySide} teamOnline={teamOnline} />;
}
