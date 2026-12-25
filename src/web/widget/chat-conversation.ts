import type { Id, SatisfactionScore, WidgetAttachment, WidgetChatSession } from "../../shared/types";
import type { LiveWidget } from "./widget-source";

/**
 * What the widget's chat screen needs from a conversation, whether its replies are
 * simulated (the settings preview, the demo on mock data) or real (the demo against
 * the Worker): use-simulated-chat.ts and use-live-chat.ts.
 */

export type ChatEntry =
  | { kind: "customer"; id: string; text: string; attachments: WidgetAttachment[] }
  | { kind: "agent"; id: string; text: string; author: string; ai: boolean; photoUrl: string | null; attachments: WidgetAttachment[] }
  | { kind: "event"; id: string; text: string };

/** Uploads a file the customer picked, before the message that carries it. */
export type UploadFile = (file: File) => Promise<WidgetAttachment>;

/** Fetches one of the conversation's files with the token that may open it. */
export type DownloadFile = (attachment: WidgetAttachment) => Promise<Blob>;

/** A chat on the server and the token that opens it: just started, or picked up again. */
export type ResumedChat = Pick<WidgetChatSession, "token" | "chat">;

/** What a chat's screen starts from: a real chat on the server, or the settings preview's first message, answered by a made-up teammate. */
export type ChatOpening = { kind: "live"; live: LiveWidget; chat: ResumedChat } | { kind: "simulated"; teammateName: string; message: string };

export interface ChatConversation {
  /** The conversation's id; null in a simulated chat. */
  conversationId: Id | null;
  entries: ChatEntry[];
  /** Who is writing a reply right now, or null. */
  typingAuthor: string | null;
  /** What to tell the customer when the last step failed, or null. */
  error: string | null;
  /** The team ended the chat from their side. */
  endedByTeam: boolean;
  /** Resolves true once the message is sent, or false when it failed (the error says why), so the composer can give the text back. */
  send: (text: string, attachments: WidgetAttachment[]) => Promise<boolean>;
  /** The customer's draft has text in it, or is empty again. */
  setTyping: (typing: boolean) => void;
  end: () => void;
  /** Resolves once the rating is saved; rejects with what to tell the customer. */
  rate: (score: SatisfactionScore, comment: string) => Promise<void>;
  downloadFile: DownloadFile;
  /** Null while files are off. */
  uploadFile: UploadFile | null;
}
