import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { Sparkles } from "lucide-react";
import type { ReplyDraft, Ticket } from "../../../shared/types";
import { useAddMessage, useDraftAiReply, useEndChat } from "../../api/queries";
import { Button } from "../../components/button";
import { describedBy, Textarea } from "../../components/fields";
import { Segmented } from "../../components/toggles";
import { InlineMessage } from "../../components/states";
import { readDraftFiles, saveDraftFiles } from "./drafts";
import { useReplyDraftText } from "./use-reply-draft";
import { useToast } from "../../components/toast";
import { cx } from "../../lib/cx";
import { errorMessage } from "../../lib/validation";
import { firstName } from "../../lib/format";
import { formatCombo } from "../../shortcuts/format";
import { useShortcut } from "../../shortcuts/handlers";
import { useShortcutBindings } from "../../shortcuts/use-shortcut-bindings";
import { AcceptChatBar } from "./accept-chat-bar";
import { SavedRepliesMenu, ToolbarAction } from "./composer-toolbar";
import { useReplyInserter } from "./reply-insert";
import { AttachButton, AttachmentTray, DropOverlay, useFileDrop } from "./attachment-picker";
import { useMessageAttachments } from "./use-message-attachments";
import { CollisionWarning } from "./ticket-presence";
import { useReportTicketPresence } from "../../api/presence";
import { useTicketChanges } from "./use-ticket-changes";
import { SignaturePreview } from "./signature-preview";
import { replyGoesByEmail } from "../../../shared/signature";

/** A waiting chat shows the Accept bar; everything else gets the reply box. */
export function Composer({ ticket, savedDraft }: { ticket: Ticket; savedDraft: ReplyDraft | null }) {
  if (ticket.chat?.status === "waiting") {
    return <AcceptChatBar ticket={ticket} />;
  }
  return <ReplyComposer ticket={ticket} savedDraft={savedDraft} />;
}

/** What happens once a message is saved: nothing more, close the ticket, or end the chat. */
type AfterSend = "nothing" | "close" | "endChat";

/**
 * Write a reply or an internal note. Drafts with AI and inserts saved replies.
 * In an active chat, Enter sends and "End chat" takes the place of "Send and
 * close". Once a chat has ended, replies go by email like any ticket. A reply
 * on a closed ticket moves it to Pending.
 */
function ReplyComposer({ ticket, savedDraft }: { ticket: Ticket; savedDraft: ReplyDraft | null }) {
  const { t } = useTranslation("inbox");
  const { showToast } = useToast();
  // Each ticket keeps its own unsent reply (the composer is remounted per ticket).
  const [initialFiles] = useState(() => readDraftFiles(ticket.id));
  const draft = useReplyDraftText(ticket.id, savedDraft);
  const { body, setBody, kind: mode, setKind: setMode } = draft;
  const [validationError, setValidationError] = useState<string | null>(null);
  const attachments = useMessageAttachments(initialFiles);
  // Sending was stopped by a file still uploading or one that failed.
  const [filesHeldSend, setFilesHeldSend] = useState(false);
  // Which send is in flight, so the button that was pressed is the one that shows the spinner.
  const [sendingAfter, setSendingAfter] = useState<AfterSend | null>(null);
  const fileDrop = useFileDrop(addFiles);
  const addMessage = useAddMessage();
  const changes = useTicketChanges(ticket);
  const endChat = useEndChat();
  const draftAiReply = useDraftAiReply();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { bindings } = useShortcutBindings();
  const sendCombo = bindings["ticket.send"];
  const customerFirstName = firstName(ticket.customerName);
  const chatStatus = ticket.chat?.status;
  const inLiveChat = chatStatus === "active";
  const ticketClosed = ticket.status === "closed";
  const enterSends = inLiveChat && mode === "reply";

  const uploadedFiles = attachments.uploaded;
  useEffect(() => {
    saveDraftFiles(ticket.id, uploadedFiles);
  }, [ticket.id, attachments.files]);

  const hasContent = body.trim() !== "" || attachments.files.length > 0;
  // Teammates see "Sara is replying…" while there's something in the box, and "viewing" otherwise.
  const writing = body.trim() !== "";
  useReportTicketPresence(ticket.id, writing ? "replying" : "viewing");

  function addFiles(files: File[]) {
    setFilesHeldSend(false);
    attachments.add(files);
  }

  /** Why the message can't go yet, or null when it can. Files have to finish uploading first. */
  function blockingFilesError(): string | null {
    if (attachments.uploading) {
      return t("common:attachments.stillUploading");
    }
    if (attachments.failed) {
      return t("common:attachments.failedUploads");
    }
    return null;
  }

  function send(afterSend: AfterSend = "nothing") {
    // The box is already empty while the message goes out, so a second press would only say "write a message".
    if (addMessage.isPending) {
      return;
    }
    if (!hasContent) {
      setValidationError(t("composer.empty"));
      return;
    }
    setValidationError(null);
    const filesNotReady = blockingFilesError() !== null;
    setFilesHeldSend(filesNotReady);
    if (filesNotReady) {
      return;
    }
    // Clear the box straight away; the message is already in the thread. Put the text and files back if sending fails.
    const sentText = body;
    const sentFiles = uploadedFiles;
    setBody("");
    attachments.clear();
    setSendingAfter(afterSend);
    addMessage.mutate(
      { ticketId: ticket.id, kind: mode, body: sentText.trim(), attachments: sentFiles },
      {
        onSuccess: () => {
          announceSent(afterSend);
          finishAfterSend(afterSend);
        },
        onError: () => {
          setBody(sentText);
          attachments.restore(sentFiles);
        },
        onSettled: () => setSendingAfter(null),
      },
    );
  }

  /**
   * In a live chat the message shows up in the thread straight away, so only notes get a toast.
   * A reply on a closed ticket says it moved to Pending, unless the ticket is being closed again.
   */
  function announceSent(afterSend: AfterSend) {
    if (mode === "note") {
      showToast(t("composer.noteAdded"));
      return;
    }
    if (inLiveChat) {
      return;
    }
    if (ticketClosed && afterSend !== "close") {
      showToast(t("composer.sentNowPending"));
      return;
    }
    showToast(t("composer.sent"));
  }

  function finishAfterSend(afterSend: AfterSend) {
    if (afterSend === "close") {
      changes.closeAfterSending();
    }
    if (afterSend === "endChat") {
      finishChat();
    }
  }

  function finishChat() {
    endChat.mutate(ticket.id, { onSuccess: () => showToast(t("chat.endedToast")) });
  }

  /** Sends what's written, if anything, then ends the chat. */
  function sendAndEndChat() {
    if (!hasContent) {
      finishChat();
      return;
    }
    send("endChat");
  }

  function insert(text: string) {
    draft.append(text);
    setValidationError(null);
  }

  /** Enter sends and Shift+Enter adds a new line, the convention in chat windows. */
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    const plainEnter = event.key === "Enter" && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey;
    if (enterSends && plainEnter && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send();
    }
  }

  useShortcut("ticket.focusReply", () => textareaRef.current?.focus());
  useShortcut("ticket.send", () => send());
  useReplyInserter(insert);
  const fieldId = useId();
  const hintId = useId();

  function draftWithAi() {
    draftAiReply.mutate(ticket.id, { onSuccess: (aiReply) => insert(aiReply) });
  }

  /**
   * Shown in the footer row, not under the field, so switching Reply/Note never changes the composer's height.
   * A note never changes the status, so the closed-ticket line shows only for replies.
   */
  function modeHint(): string | null {
    if (mode === "note") {
      return t("composer.noteHint");
    }
    const chatEnded = chatStatus === "ended";
    if (ticketClosed && chatEnded) {
      return t("composer.closedEmailHint", { name: customerFirstName });
    }
    if (ticketClosed) {
      return t("composer.closedHint");
    }
    if (chatEnded) {
      return t("chat.emailHint", { name: customerFirstName });
    }
    return null;
  }

  /** The field's own error wins over the footer hint, as it does for every field. */
  function hintDescribedBy(): string | undefined {
    if (validationError) {
      return describedBy(fieldId, validationError);
    }
    if (hint) {
      return hintId;
    }
    return undefined;
  }

  function keysHint(): string | null {
    if (enterSends) {
      return t("chat.enterHint", { send: formatCombo("enter"), newLine: formatCombo("shift+enter") });
    }
    if (sendCombo) {
      return t("composer.shortcut", { keys: formatCombo(sendCombo) });
    }
    return null;
  }

  /** "End chat" in a live chat, "Send and close" everywhere else. */
  function finishButton() {
    if (inLiveChat) {
      return (
        <Button onClick={sendAndEndChat} loading={endChat.isPending || sendingAfter === "endChat"} disabled={addMessage.isPending}>
          {t("chat.end")}
        </Button>
      );
    }
    return (
      <Button onClick={() => send("close")} loading={sendingAfter === "close"} disabled={addMessage.isPending}>
        {t("composer.sendAndClose")}
      </Button>
    );
  }

  const sendError = errorMessage(addMessage.error, t("composer.sendFailed"));
  // The server says what to fix, like a missing API key.
  const aiError = errorMessage(draftAiReply.error, t("composer.aiDraftFailed"));
  const endError = errorMessage(endChat.error, t("chat.endFailed"));
  // Gone by itself once the files finish uploading or the failed ones are removed.
  const filesError = filesHeldSend ? blockingFilesError() : null;
  // The reply went out; only the close that follows it failed.
  const closeError = errorMessage(changes.error, t("composer.closeFailed"));
  const rows = inLiveChat ? 2 : 4;

  const hint = modeHint();
  // With a hint, the text keeps 12rem beside the buttons and wraps there. On a closed ticket in a narrow
  // composer it takes its own line in Reply and Note alike, so switching between them keeps the height.
  const footerTextClasses = cx("flex min-w-0 flex-1 flex-col text-xs text-muted", hint && "basis-48", ticketClosed && "@max-3xl:basis-full");

  return (
    <div
      {...fileDrop.dropProps}
      className={cx("relative border-t px-(--es-column-gutter) py-4", mode === "note" ? "border-note-line bg-note-bg" : "border-line bg-surface")}
    >
      <DropOverlay visible={fileDrop.dragging} />
      <div className="mx-auto flex max-w-3xl flex-col gap-3">
        <CollisionWarning ticketId={ticket.id} writing={writing} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segmented
            label={t("composer.mode")}
            value={mode}
            onChange={setMode}
            options={[
              { value: "reply", label: t("composer.reply") },
              { value: "note", label: t("composer.note") },
            ]}
          />
          <div className="flex items-center gap-1">
            <AttachButton onFiles={addFiles} />
            <SavedRepliesMenu onPick={insert} />
            {mode === "reply" ? (
              <ToolbarAction
                label={draftAiReply.isPending ? t("composer.aiDrafting") : t("composer.aiDraft")}
                icon={<Sparkles className="size-4" aria-hidden="true" />}
                loading={draftAiReply.isPending}
                onClick={draftWithAi}
              />
            ) : null}
          </div>
        </div>

        <Textarea
          id={fieldId}
          ref={textareaRef}
          aria-label={mode === "reply" ? t("composer.reply") : t("composer.note")}
          value={body}
          onChange={(event) => {
            setBody(event.target.value);
            setValidationError(null);
          }}
          onKeyDown={onKeyDown}
          rows={rows}
          placeholder={mode === "reply" ? t("composer.replyPlaceholder", { name: customerFirstName }) : t("composer.notePlaceholder")}
          error={validationError}
          footer={mode === "reply" && replyGoesByEmail(ticket.chat) ? <SignaturePreview /> : null}
          aria-describedby={hintDescribedBy()}
        />

        <AttachmentTray attachments={attachments} />
        {filesError ? <InlineMessage tone="error">{filesError}</InlineMessage> : null}
        {sendError ? <InlineMessage tone="error">{sendError}</InlineMessage> : null}
        {draft.saveFailed ? <InlineMessage tone="error">{t("composer.draftNotSaved")}</InlineMessage> : null}
        {aiError ? <InlineMessage tone="error">{aiError}</InlineMessage> : null}
        {endError ? <InlineMessage tone="error">{endError}</InlineMessage> : null}
        {closeError ? <InlineMessage tone="error">{closeError}</InlineMessage> : null}

        <div className="flex flex-wrap items-center justify-end gap-2">
          <p className={footerTextClasses}>
            {hint ? <span id={hintId}>{hint}</span> : null}
            <span className="@max-lg:hidden">{keysHint()}</span>
          </p>
          {mode === "reply" ? (
            <>
              {finishButton()}
              <Button variant="primary" onClick={() => send()} loading={sendingAfter === "nothing"} disabled={addMessage.isPending}>
                {t("composer.send")}
              </Button>
            </>
          ) : (
            <Button variant="primary" onClick={() => send()} loading={sendingAfter === "nothing"} disabled={addMessage.isPending}>
              {t("composer.addNote")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
