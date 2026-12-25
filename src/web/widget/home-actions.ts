import type { WidgetArticleSummary } from "../../shared/types";
import type { HeldChat } from "./use-held-chat";
import type { Suggestions } from "./use-widget-content";

/** What the first screens of both layouts show and do. */
export interface HomeActions {
  brandColor: string;
  /** Articles for the question so far, or the most read ones; empty while suggestions are off. */
  suggestions: Suggestions;
  /** Asking gets an AI answer; otherwise it opens the contact form. */
  canAnswer: boolean;
  question: string;
  onQuestionChange: (value: string) => void;
  onOpenArticle: (article: WidgetArticleSummary) => void;
  onAsk: () => void;
  onContact: () => void;
  /** The widget offers live chat. */
  liveChat: boolean;
  teamOnline: boolean;
  chat: HeldChat;
}
