import type { Id, WidgetArticleSummary } from "../../shared/types";
import type { HeldChat } from "./use-held-chat";
import type { Suggestions } from "./use-widget-content";

/** What the big column shows, so the list beside it can highlight it. */
export type OpenItem = { kind: "chat" } | { kind: "article"; id: Id } | { kind: "conversation"; id: Id };

/** What the first screens of both layouts show and do. */
export interface HomeActions {
  brandColor: string;
  /** Articles for the question so far, or the most read ones; empty while suggestions are off. */
  suggestions: Suggestions;
  /** Asking gets an AI answer; otherwise it opens the form. */
  canAnswer: boolean;
  question: string;
  onQuestionChange: (value: string) => void;
  onOpenArticle: (article: WidgetArticleSummary) => void;
  onAsk: () => void;
  /** Opens the form, or the open chat when there is one. */
  onContact: () => void;
  /** Opens the form while a chat is open. The new conversation takes its place; the old one stays in the visitor's list. */
  onNewConversation: () => void;
  /** The form starts a live chat, rather than an email conversation. */
  liveChat: boolean;
  teamOnline: boolean;
  /** Null while there is one column, or the big one shows the form. */
  openItem: OpenItem | null;
  chat: HeldChat;
}
