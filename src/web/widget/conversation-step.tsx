import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Id, WidgetAttachment, WidgetChatSession, WidgetConversation } from "../../shared/types";
import type { DownloadFile, UploadFile } from "./chat-conversation";
import { attachmentIdsOf, entriesOf } from "./use-live-chat";
import { readVisitorToken } from "./visitor-memory";
import { failureText } from "./widget-api";
import { Composer, Transcript } from "./widget-chat";
import type { LiveWidget } from "./widget-source";
import { WidgetBackButton, WidgetFailure, WidgetSpinner } from "./widget-ui";

/**
 * One of the visitor's conversations, opened from their list: the whole thread and a
 * reply box. A reply to a closed conversation opens it again. A chat that's still open
 * is picked up straight away instead, so the visitor carries on in the live chat screen.
 */

interface ConversationStepProps {
  live: LiveWidget;
  conversationId: Id;
  brandColor: string;
  /** In the big column the list is still on screen, so there is no Back. */
  showBack: boolean;
  onBack: () => void;
  onContinueChat: (session: WidgetChatSession) => void;
  /** A reply went, which can open a closed conversation again. */
  onReplied: () => void;
  /** The widget's "Let customers attach files" setting. */
  filesAllowed: boolean;
}

type LoadState = { kind: "loading" } | { kind: "failed"; message: string } | { kind: "ready"; conversation: WidgetConversation };

/** Replies go by message here, so nobody sees the visitor typing. */
function ignoreTyping() {}

export function ConversationStep({ live, conversationId, brandColor, showBack, onBack, onContinueChat, onReplied, filesAllowed }: ConversationStepProps) {
  const { t } = useTranslation("widget");
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);

  /** Leaving for another conversation while this one loads drops its answer, so it can't open over the other. */
  function load() {
    const token = readVisitorToken(live.embedKey);
    if (!token) {
      onBack();
      return;
    }
    setState({ kind: "loading" });
    let current = true;
    async function openConversation(visitorToken: string) {
      try {
        const conversation = await live.api.getConversation(visitorToken, conversationId);
        if (!conversation.summary.chatOpen) {
          if (current) {
            setState({ kind: "ready", conversation });
          }
          return;
        }
        const session = await live.api.resumeChat(visitorToken, conversationId);
        if (current) {
          onContinueChat(session);
        }
      } catch (failure) {
        if (current) {
          setState({ kind: "failed", message: failureText(failure, t("history.conversationFailed")) });
        }
      }
    }
    void openConversation(token);
    return () => {
      current = false;
    };
  }

  useEffect(load, [live, conversationId, attempt]);

  async function reply(text: string, attachments: WidgetAttachment[]): Promise<boolean> {
    const token = readVisitorToken(live.embedKey);
    if (!token) {
      onBack();
      return false;
    }
    try {
      const conversation = await live.api.replyToConversation(token, conversationId, { body: text, attachmentIds: attachmentIdsOf(attachments) });
      setState({ kind: "ready", conversation });
      setError(null);
      onReplied();
      return true;
    } catch (failure) {
      setError(failureText(failure, t("history.replyFailed")));
      return false;
    }
  }

  if (state.kind !== "ready") {
    return (
      <div className="flex flex-col gap-3 p-[18px]">
        {showBack ? <WidgetBackButton onBack={onBack} /> : null}
        {state.kind === "loading" ? (
          <p className="flex items-center gap-2 text-[14px] text-widget-muted">
            <WidgetSpinner />
            {t("history.loading")}
          </p>
        ) : (
          <WidgetFailure message={state.message} brandColor={brandColor} onRetry={() => setAttempt((count) => count + 1)} />
        )}
      </div>
    );
  }

  const { summary, lines } = state.conversation;
  const visitorToken = readVisitorToken(live.embedKey);
  let downloadFile: DownloadFile | null = null;
  let uploadFile: UploadFile | null = null;
  if (visitorToken) {
    downloadFile = (attachment) => live.api.downloadConversationAttachment(visitorToken, conversationId, attachment.id);
    if (filesAllowed) {
      uploadFile = (file) => live.api.uploadConversationFile(visitorToken, file);
    }
  }
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-col gap-1 border-b border-widget-line px-3 py-2">
        {showBack ? <WidgetBackButton onBack={onBack} /> : null}
        <p className="truncate text-[14px] font-semibold">{summary.subject}</p>
      </div>
      <Transcript entries={entriesOf(lines, t)} brandColor={brandColor} typingAuthor={null} downloadFile={downloadFile} />
      {error ? (
        <p role="alert" className="px-3 pb-1 text-[13px] text-[var(--es-red)]">
          {error}
        </p>
      ) : null}
      {summary.closed ? <p className="px-3 pb-1 text-[13px] text-widget-muted">{t("history.closedNote")}</p> : null}
      <Composer brandColor={brandColor} uploadFile={uploadFile} onSend={reply} onTypingChange={ignoreTyping} />
    </div>
  );
}
