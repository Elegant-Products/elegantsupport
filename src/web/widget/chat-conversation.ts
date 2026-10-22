import type { SatisfactionScore } from "../../shared/types";

/**
 * What the widget's chat screen needs from a conversation, whether its replies are
 * simulated (the settings preview, the demo on mock data) or real (the demo against
 * the Worker): use-simulated-chat.ts and use-live-chat.ts.
 */

export type ChatEntry =
  | { kind: "customer"; id: string; text: string }
  | { kind: "agent"; id: string; text: string; author: string; ai: boolean }
  | { kind: "event"; id: string; text: string };

export interface ChatConversation {
  entries: ChatEntry[];
  /** Who is writing a reply right now, or null. */
  typingAuthor: string | null;
  /** What to tell the customer when the last step failed, or null. */
  error: string | null;
  /** The team ended the chat from their side. */
  endedByTeam: boolean;
  /** Resolves true once the message is sent, or false when it failed (the error says why), so the composer can give the text back. */
  send: (text: string) => Promise<boolean>;
  /** The customer's draft has text in it, or is empty again. */
  setTyping: (typing: boolean) => void;
  end: () => void;
  /** Resolves once the rating is saved; rejects with what to tell the customer. */
  rate: (score: SatisfactionScore, comment: string) => Promise<void>;
}
