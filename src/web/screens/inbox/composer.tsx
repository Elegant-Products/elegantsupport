import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { MessageSquareText, Sparkles } from "lucide-react";
import type { Ticket } from "../../../shared/types";
import { useAddMessage, useDraftAiReply, useSavedReplies, useUpdateTicket } from "../../api/queries";
import { Button } from "../../components/button";
import { Textarea } from "../../components/fields";
import { Segmented } from "../../components/toggles";
import { Menu, MenuItem } from "../../components/menu";
import { InlineMessage } from "../../components/states";
import { useToast } from "../../components/toast";
import { cx } from "../../lib/cx";
import { formatCombo } from "../../shortcuts/format";
import { useShortcut } from "../../shortcuts/handlers";
import { useShortcutBindings } from "../../shortcuts/use-shortcut-bindings";
import { useReplyInserter } from "./reply-insert";

type Mode = "reply" | "note";

/** Write a reply or an internal note. Drafts with AI and inserts saved replies. */
export function Composer({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation("inbox");
  const { showToast } = useToast();
  const [mode, setMode] = useState<Mode>("reply");
  const [body, setBody] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const addMessage = useAddMessage();
  const updateTicket = useUpdateTicket();
  const draftAiReply = useDraftAiReply();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { bindings } = useShortcutBindings();
  const sendCombo = bindings["ticket.send"];
  const firstName = ticket.customerName.split(" ")[0];

  function send(closeAfter: boolean) {
    if (body.trim() === "") {
      setValidationError(t("composer.empty"));
      return;
    }
    setValidationError(null);
    addMessage.mutate(
      { ticketId: ticket.id, kind: mode, body: body.trim() },
      {
        onSuccess: () => {
          setBody("");
          showToast(mode === "reply" ? t("composer.sent") : t("composer.noteAdded"));
          if (closeAfter) {
            updateTicket.mutate({ ticketId: ticket.id, patch: { status: "closed" } });
          }
        },
      },
    );
  }

  function insert(text: string) {
    setBody((current) => (current.trim() === "" ? text : `${current}\n\n${text}`));
    setValidationError(null);
  }

  useShortcut("ticket.focusReply", () => textareaRef.current?.focus());
  useShortcut("ticket.send", () => send(false));
  useReplyInserter(insert);

  function draftWithAi() {
    draftAiReply.mutate(ticket.id, { onSuccess: (draft) => insert(draft) });
  }

  const sendError = addMessage.isError ? t("composer.sendFailed") : null;
  const aiError = draftAiReply.isError ? t("composer.aiDraftFailed") : null;

  return (
    <div className={cx("border-t px-6 py-4 max-sm:px-4", mode === "note" ? "border-note-line bg-note-bg" : "border-line bg-surface")}>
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
            <SavedRepliesMenu onPick={insert} />
            {mode === "reply" ? (
              <Button size="small" variant="ghost" icon={<Sparkles className="size-4" />} loading={draftAiReply.isPending} onClick={draftWithAi}>
                {draftAiReply.isPending ? t("composer.aiDrafting") : t("composer.aiDraft")}
              </Button>
            ) : null}
          </div>
        </div>

        <Textarea
          ref={textareaRef}
          aria-label={mode === "reply" ? t("composer.reply") : t("composer.note")}
          value={body}
          onChange={(event) => {
            setBody(event.target.value);
            setValidationError(null);
          }}
          rows={4}
          placeholder={mode === "reply" ? t("composer.replyPlaceholder", { name: firstName }) : t("composer.notePlaceholder")}
          error={validationError}
          hint={mode === "note" ? t("composer.noteHint") : undefined}
        />

        {sendError ? <InlineMessage tone="error">{sendError}</InlineMessage> : null}
        {aiError ? <InlineMessage tone="error">{aiError}</InlineMessage> : null}

        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="mr-auto text-xs text-muted max-sm:hidden">{sendCombo ? t("composer.shortcut", { keys: formatCombo(sendCombo) }) : null}</span>
          {mode === "reply" ? (
            <>
              <Button onClick={() => send(true)} disabled={addMessage.isPending}>
                {t("composer.sendAndClose")}
              </Button>
              <Button variant="primary" onClick={() => send(false)} loading={addMessage.isPending}>
                {t("composer.send")}
              </Button>
            </>
          ) : (
            <Button variant="primary" onClick={() => send(false)} loading={addMessage.isPending}>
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
      trigger={(props) => (
        <Button {...props} size="small" variant="ghost" icon={<MessageSquareText className="size-4" />}>
          {t("composer.savedReplies")}
        </Button>
      )}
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
