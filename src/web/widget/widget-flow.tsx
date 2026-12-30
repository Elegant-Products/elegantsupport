import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Id, WidgetArticleSummary, WidgetCustomerSettings, WidgetRatingSettings } from "../../shared/types";
import { AnswerStep } from "./answer-step";
import type { ResumedChat } from "./chat-conversation";
import { ArticleStep } from "./article-step";
import { ConversationStep } from "./conversation-step";
import { DoneStep } from "./done-step";
import { focusStart, hasShownFocus } from "./focus";
import { FormStep } from "./form-step";
import { HistoryStep } from "./history-step";
import { HelpTab } from "./help-tab";
import type { HomeActions, OpenItem } from "./home-actions";
import { HomeStep } from "./home-step";
import { HomeTab, MessagesTab } from "./tab-screens";
import type { HeldChat } from "./use-held-chat";
import { useContactDraft } from "./use-contact-draft";
import { useArticleSuggestions, useCollections } from "./use-widget-content";
import { WidgetChat } from "./widget-chat";
import type { WidgetBrand, WidgetFrame } from "./widget-header";
import { SimpleLayout, TabsLayout, type WidgetTab } from "./widget-layouts";
import type { WidgetContactForm, WidgetSource } from "./widget-source";

/**
 * The widget's screens inside its panel. Both layouts share them: from the first screen
 * (or a tab) to an article, or the AI answer → the form → the chat it starts,
 * or "We got your message" while live chat is off; or the visitor's past conversations →
 * one of them. The chat sits beside these screens rather than among them, since it carries
 * on while another one shows (use-held-chat.ts). Enlarged with tabs, the tabs stay on the
 * left as the list, and what is opened from them shows on the right, over the chat.
 * The dashboard's preview and widget.js both show exactly this; only the source behind it
 * differs (widget-source.ts).
 */

/** "start" is the simple layout's first screen, or the tabs layout's current tab. */
type Step = "start" | "article" | "answer" | "form" | "sent" | "solved" | "history" | "conversation";

/** What is opened from a tab: beside it when there is room, in its place otherwise. */
const DETAIL_STEPS: Step[] = ["article", "answer", "solved", "conversation"];

interface WidgetFlowProps {
  brand: WidgetBrand;
  frame: WidgetFrame;
  /** Enlarged with tabs: the chat, or the form that starts one, shows beside the other screens. */
  sideBySide: boolean;
  settings: WidgetCustomerSettings;
  /** How a chat's "Chat ended" screen asks for a rating; null when ratings are off. */
  rating: WidgetRatingSettings | null;
  source: WidgetSource;
  /** Whether anyone who answers chats is online. */
  teamOnline: boolean;
  chat: HeldChat;
}

export function WidgetFlow({ brand, frame, sideBySide, settings, rating, source, teamOnline, chat }: WidgetFlowProps) {
  const { t } = useTranslation("widget");
  const [step, setStep] = useState<Step>("start");
  const [tab, setTab] = useState<WidgetTab>("home");
  const [question, setQuestion] = useState("");
  const [chosenArticle, setChosenArticle] = useState<WidgetArticleSummary | null>(null);
  const [askedQuestion, setAskedQuestion] = useState("");
  const [openCollectionId, setOpenCollectionId] = useState<Id | null>(null);
  const [sentTo, setSentTo] = useState("");
  const [openConversationId, setOpenConversationId] = useState<Id | null>(null);
  const [listVersion, setListVersion] = useState(0);
  const suggestions = useArticleSuggestions(source, question, settings.articleSuggestions);
  const collections = useCollections(source, settings.articleSuggestions && tab === "help");
  const screenRef = useRef<HTMLDivElement>(null);
  const chatRef = useRef<HTMLDivElement>(null);
  const firstScreen = useRef(true);
  const hasTabs = settings.layout === "tabs";
  const { brandColor } = brand;
  const draft = useContactDraft(source.history?.embedKey ?? null);
  const formIsBeside = sideBySide && !chat.started;
  // With a chat open, the form starts another conversation: it covers the chat, like an article does.
  const formIsDetail = step === "form" && chat.started;
  const detailIsBeside = sideBySide && (DETAIL_STEPS.includes(step) || formIsDetail);
  // Going back to the chat puts it over the detail, which stays open for the small size.
  const detailCoversChat = detailIsBeside && !chat.shown;
  const { setCovered } = chat;

  useEffect(() => setCovered(detailCoversChat), [setCovered, detailCoversChat]);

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
    if (step === "form" && formIsBeside && chatRef.current) {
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
    setOpenCollectionId(null);
    setChosenArticle(null);
    setOpenConversationId(null);
  }

  /** Back to the list, as it was: the same category, or the same search. */
  function backToList() {
    setStep("start");
  }

  function refreshList() {
    setListVersion((version) => version + 1);
  }

  function openTab(next: WidgetTab) {
    setTab(next);
    if (detailCoversChat) {
      setQuestion("");
      setOpenCollectionId(null);
      return;
    }
    restart();
  }

  function openDetail(next: Step) {
    chat.leave();
    setStep(next);
  }

  function openConversation(conversationId: Id) {
    setOpenConversationId(conversationId);
    openDetail("conversation");
  }

  function continueChat(session: ResumedChat) {
    if (source.history) {
      restart();
      chat.open({ kind: "live", live: source.history, chat: session });
      refreshList();
    }
  }

  function openArticle(article: WidgetArticleSummary) {
    setChosenArticle(article);
    openDetail("article");
  }

  /** The form, with the question they already typed; or the chat they have open. */
  function contact() {
    if (chat.started) {
      chat.show();
      return;
    }
    openForm();
  }

  function startNewConversation() {
    chat.leave();
    openForm();
  }

  function openForm() {
    draft.startWith(question);
    setStep("form");
    // Already in sight beside the tabs, it only needs the focus.
    if (formIsBeside && chatRef.current) {
      focusStart(chatRef.current);
    }
  }

  async function sendForm(form: WidgetContactForm) {
    if (settings.liveChat) {
      const opening = await source.startChat(form);
      draft.clear();
      restart();
      chat.open(opening);
      refreshList();
      return;
    }
    await source.sendMessage(form);
    draft.clear();
    setSentTo(form.email);
    setStep("sent");
  }

  function askQuestion() {
    if (settings.aiAnswers) {
      setAskedQuestion(question);
      openDetail("answer");
      return;
    }
    contact();
  }

  function findOpenItem(): OpenItem | null {
    if (!sideBySide) {
      return null;
    }
    if (detailCoversChat && step === "article" && chosenArticle) {
      return { kind: "article", id: chosenArticle.id };
    }
    if (detailCoversChat && step === "conversation" && openConversationId) {
      return { kind: "conversation", id: openConversationId };
    }
    if (!detailCoversChat && chat.started) {
      return { kind: "chat" };
    }
    return null;
  }

  const openItem = findOpenItem();
  const actions: HomeActions = {
    brandColor,
    suggestions,
    canAnswer: settings.aiAnswers,
    question,
    onQuestionChange: setQuestion,
    onOpenArticle: openArticle,
    onAsk: askQuestion,
    onContact: contact,
    onNewConversation: startNewConversation,
    liveChat: settings.liveChat,
    teamOnline,
    openItem,
    chat,
  };

  function startScreen(): ReactNode {
    if (!hasTabs) {
      return <HomeStep actions={actions} onHistory={source.history ? () => setStep("history") : null} />;
    }
    if (tab === "messages") {
      return <MessagesTab actions={actions} history={source.history} listVersion={listVersion} onOpenConversation={openConversation} />;
    }
    if (tab === "help") {
      return (
        <HelpTab
          actions={actions}
          collections={settings.articleSuggestions ? collections : null}
          openCollectionId={openCollectionId}
          onOpenCollection={setOpenCollectionId}
        />
      );
    }
    return <HomeTab actions={actions} brand={brand} />;
  }

  function form(onBack: (() => void) | null): ReactNode {
    return (
      <FormStep
        settings={settings}
        brandColor={brandColor}
        teamOnline={teamOnline}
        draft={draft}
        turnstileFrameUrl={source.turnstileFrameUrl}
        supportEmail={source.supportEmail}
        onSend={sendForm}
        onBack={onBack}
      />
    );
  }

  function detailScreen(): ReactNode {
    if (step === "article" && chosenArticle) {
      return (
        <ArticleStep
          key={chosenArticle.id}
          article={chosenArticle}
          source={source}
          brandColor={brandColor}
          onBack={detailIsBeside ? null : backToList}
          onStillNeedHelp={contact}
        />
      );
    }
    if (step === "answer") {
      return (
        <AnswerStep
          key={askedQuestion}
          question={askedQuestion}
          answer={source.answer}
          brandColor={brandColor}
          onSolved={() => setStep("solved")}
          onStillNeedHelp={contact}
          onBack={detailIsBeside ? null : backToList}
        />
      );
    }
    if (step === "conversation" && source.history && openConversationId) {
      return (
        <ConversationStep
          key={openConversationId}
          live={source.history}
          conversationId={openConversationId}
          brandColor={brandColor}
          showBack={!detailIsBeside}
          onBack={() => setStep(hasTabs ? "start" : "history")}
          onContinueChat={continueChat}
          onReplied={refreshList}
          filesAllowed={settings.attachments}
        />
      );
    }
    if (step === "solved") {
      return <DoneStep brandColor={brandColor} title={t("solved.title")} body={t("solved.body")} onBack={restart} />;
    }
    return null;
  }

  /** What covers the chat beside the tabs. */
  function screenOverChat(): ReactNode {
    return formIsDetail ? form(null) : detailScreen();
  }

  // Enlarged halfway through the form: it carries on beside the tabs.
  const formMovedBeside = step === "form" && formIsBeside;
  const showsStart = step === "start" || formMovedBeside || detailIsBeside;

  const screen = (
    <>
      {showsStart ? startScreen() : null}
      {detailIsBeside ? null : detailScreen()}
      {step === "form" && !formIsBeside && !detailIsBeside ? form(restart) : null}
      {step === "history" && source.history ? (
        <HistoryStep
          live={source.history}
          brandColor={brandColor}
          openChat={chat}
          openItem={null}
          listVersion={listVersion}
          onBack={restart}
          onOpen={openConversation}
        />
      ) : null}
      {step === "sent" ? <DoneStep brandColor={brandColor} title={t("sent.title")} body={t("sent.body", { email: sentTo })} onBack={restart} /> : null}
    </>
  );

  let chatScreen: ReactNode = null;
  if (formIsBeside) {
    chatScreen = form(null);
  }
  if (chat.screen) {
    chatScreen = (
      <WidgetChat
        key={chat.screen.key}
        opening={chat.screen.opening}
        brandColor={brandColor}
        teamOnline={teamOnline}
        aiFirstResponder={settings.aiFirstResponder}
        rating={rating}
        filesAllowed={settings.attachments}
        // The tabs layout's header over the chat has Back.
        onBack={hasTabs ? null : chat.leave}
        onFinish={chat.finish}
        onProgress={chat.onProgress}
      />
    );
  }

  const shared = { brand, frame, chat, screen, chatScreen, screenRef, chatRef };
  if (!hasTabs) {
    return <SimpleLayout {...shared} />;
  }
  return (
    <TabsLayout
      {...shared}
      currentTab={showsStart ? tab : null}
      onTab={openTab}
      sideBySide={sideBySide}
      detail={detailCoversChat ? screenOverChat() : null}
      onLeaveDetail={contact}
      teamOnline={teamOnline}
    />
  );
}
