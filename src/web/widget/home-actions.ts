import type { WidgetArticleSummary } from "../../shared/types";
import type { HeldChat } from "./use-held-chat";
import type { Suggestions } from "./use-widget-content";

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
  /** The form starts a live chat, rather than an email conversation. */
  liveChat: boolean;
  teamOnline: boolean;
  chat: HeldChat;
}
