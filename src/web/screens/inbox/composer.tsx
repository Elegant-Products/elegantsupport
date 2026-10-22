import { useEffect, useId, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MessageSquareText, Sparkles } from "lucide-react";
import type { Ticket } from "../../../shared/types";
import { useAddMessage, useDraftAiReply, useEndChat, useSavedReplies } from "../../api/queries";
import { Button, IconButton } from "../../components/button";
import { describedBy, Textarea } from "../../components/fields";
import { Segmented } from "../../components/toggles";
import { Menu, MenuItem } from "../../components/menu";
import { InlineMessage, Spinner } from "../../components/states";
import { readDraft, saveDraft, type DraftMode } from "./drafts";
import { useToast } from "../../components/toast";
import { cx } from "../../lib/cx";
import { firstName } from "../../lib/format";
import { formatCombo } from "../../shortcuts/format";
import { useShortcut } from "../../shortcuts/handlers";
import { useShortcutBindings } from "../../shortcuts/use-shortcut-bindings";
import { AcceptChatBar } from "./accept-chat-bar";
import { useReplyInserter } from "./reply-insert";
import { AttachButton, AttachmentTray, DropOverlay, useFileDrop } from "./attachment-picker";
import { useMessageAttachments } from "./use-message-attachments";
import { useTicketChanges } from "./use-ticket-changes";

/** A waiting chat shows the Accept bar; everything else gets the reply box. */
export function Composer({ ticket }: { ticket: Ticket }) {
  if (ticket.chat?.status === "waiting") {
    return <AcceptChatBar ticket={ticket} />;
  }
  return <ReplyComposer ticket={ticket} />;
}

/** What happens once a message is saved: nothing more, close the ticket, or end the chat. */
type AfterSend = "nothing" | "close" | "endChat";

/**
 * Write a reply or an internal note. Drafts with AI and inserts saved replies.
 * In an active chat, Enter sends and "End chat" takes the place of "Send and
 * close". Once a chat has ended, replies go by email like any ticket. A reply
 * on a closed ticket moves it to Pending.
 */
function ReplyComposer({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation("inbox");
  const { showToast } = useToast();
  // Each ticket keeps its own unsent reply (the composer is remounted per ticket).
  const [initialDraft] = useState(() => readDraft(ticket.id));
  const [mode, setMode] = useState<DraftMode>(initialDraft.mode);
  const [body, setBody] = useState(initialDraft.body);
  const [validationError, setValidationError] = useState<string | null>(null);
  const attachments = useMessageAttachments(initialDraft.attachments);
  // Sending was stopped by a file still uploading or one that failed.
  const [filesHeldSend, setFilesHeldSend] = useState(false);
  const fileDrop = useFileDrop(addFiles);
  const addMessage = useAddMessage();
  const changes = useTicketChanges(ticket.id);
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
    saveDraft(ticket.id, { body, mode, attachments: uploadedFiles });
  }, [ticket.id, body, mode, attachments.files]);

  const hasContent = body.trim() !== "" || attachments.files.length > 0;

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
    setBody((current) => (current.trim() === "" ? text : `${current}\n\n${text}`));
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
    draftAiReply.mutate(ticket.id, { onSuccess: (draft) => insert(draft) });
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
        <Button onClick={sendAndEndChat} loading={endChat.isPending} disabled={addMessage.isPending}>
          {t("chat.end")}
        </Button>
      );
    }
    return (
      <Button onClick={() => send("close")} disabled={addMessage.isPending}>
        {t("composer.sendAndClose")}
      </Button>
    );
  }

  const sendError = addMessage.isError ? t("composer.sendFailed") : null;
  const aiError = draftAiReply.isError ? t("composer.aiDraftFailed") : null;
  const endError = endChat.isError ? t("chat.endFailed") : null;
  // Gone by itself once the files finish uploading or the failed ones are removed.
  const filesError = filesHeldSend ? blockingFilesError() : null;
  // The reply went out; only the close that follows it failed.
  const closeError = changes.failed ? t("composer.closeFailed") : null;
  const rows = inLiveChat ? 2 : 4;

  const hint = modeHint();
  // With a hint, the text keeps 12rem beside the buttons and wraps there. On a closed ticket in a narrow
  // composer it takes its own line in Reply and Note alike, so switching between them keeps the height.
  const footerTextClasses = cx("flex min-w-0 flex-1 flex-col text-xs text-muted", hint && "basis-48", ticketClosed && "@max-3xl:basis-full");

  return (
    <div
      {...fileDrop.dropProps}
      className={cx("relative border-t px-6 py-4 @max-lg:px-4", mode === "note" ? "border-note-line bg-note-bg" : "border-line bg-surface")}
    >
      <DropOverlay visible={fileDrop.dragging} />
      <div className="mx-auto flex max-w-3xl flex-col gap-3">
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
          aria-describedby={hintDescribedBy()}
        />

        <AttachmentTray attachments={attachments} />
        {filesError ? <InlineMessage tone="error">{filesError}</InlineMessage> : null}
        {sendError ? <InlineMessage tone="error">{sendError}</InlineMessage> : null}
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
              <Button variant="primary" onClick={() => send()}>
                {t("composer.send")}
              </Button>
            </>
          ) : (
            <Button variant="primary" onClick={() => send()}>
              {t("composer.addNote")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function SavedRepliesMenu({ onPick }: { onPick: (text: string) => void }) {
  const { t } = useTranslation("inbox");
  const savedReplies = useSavedReplies();

  return (
    <Menu
      align="end"
      width={280}
      trigger={(props) => <ToolbarAction {...props} label={t("composer.savedReplies")} icon={<MessageSquareText className="size-4" aria-hidden="true" />} />}
    >
      {savedReplies.data?.length === 0 ? <p className="px-2 py-2 text-[13px] text-muted">{t("composer.noSavedReplies")}</p> : null}
      {savedReplies.data?.map((reply) => (
        <MenuItem key={reply.id} onSelect={() => onPick(reply.body)}>
          {reply.name}
        </MenuItem>
      ))}
    </Menu>
  );
}

interface ToolbarActionProps extends ComponentProps<"button"> {
  label: string;
  icon: ReactNode;
  loading?: boolean;
}

/**
 * A composer toolbar action. In a wide composer it shows its text label; when
 * the conversation column is narrow it shows only its icon, named by its
 * tooltip, so it stays on the line with the Reply/Note switch.
 */
function ToolbarAction({ label, icon, loading = false, disabled, ...rest }: ToolbarActionProps) {
  let shownIcon = icon;
  if (loading) {
    shownIcon = <Spinner size={14} />;
  }
  return (
    <>
      <Button {...rest} size="small" variant="ghost" icon={icon} loading={loading} disabled={disabled} className="@max-md:hidden">
        {label}
      </Button>
      <IconButton {...rest} size="small" label={label} disabled={disabled || loading} aria-busy={loading || undefined} className="@min-md:hidden">
        {shownIcon}
      </IconButton>
    </>
  );
}
