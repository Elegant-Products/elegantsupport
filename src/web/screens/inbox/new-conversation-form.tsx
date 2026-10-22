import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import type { Assignee, Id, Mailbox, TicketStatus } from "../../../shared/types";
import type { ConversationRecipient } from "../../api";
import { keys, useAgents, useCurrentAgent, useStartConversation, useTags } from "../../api/queries";
import { Button } from "../../components/button";
import { TextInput, Textarea } from "../../components/fields";
import { ConfirmDialog } from "../../components/modal";
import { MultiSelect, Select, type SelectOption } from "../../components/select";
import { InlineMessage } from "../../components/states";
import { useToast } from "../../components/toast";
import { errorMessage, focusField } from "../../lib/validation";
import { useAppBack } from "../../shell/app-history";
import { useShortcut } from "../../shortcuts/handlers";
import { AttachButton, AttachmentTray, DropOverlay, useFileDrop } from "./attachment-picker";
import { SavedRepliesMenu } from "./composer-toolbar";
import { clearNewConversationDraft, readNewConversationDraft, saveNewConversationDraft, type NewConversationDraft } from "./drafts";
import { ticketPath } from "./links";
import { RecipientField, type PickedRecipient } from "./recipient-field";
import { useReplyInserter } from "./reply-insert";
import { agentOptions, assigneeFromValue, assigneeValue, statusOptions, tagOptions } from "./ticket-options";
import { useMessageAttachments } from "./use-message-attachments";
import { SignaturePreview } from "./signature-preview";

type Fields = Omit<NewConversationDraft, "attachments">;

interface FieldErrors {
  to: string | null;
  subject: string | null;
  body: string | null;
}

const noErrors: FieldErrors = { to: null, subject: null, body: null };

const fieldIds = { to: "new-conversation-to", subject: "new-conversation-subject", body: "new-conversation-body" };

function recipientForApi(recipient: PickedRecipient): ConversationRecipient {
  if (recipient.kind === "customer") {
    return { kind: "customer", customerId: recipient.customerId };
  }
  return { kind: "email", email: recipient.email };
}

function mailboxOptions(mailboxes: Mailbox[]): SelectOption[] {
  const options: SelectOption[] = [];
  for (const mailbox of mailboxes) {
    options.push({ value: mailbox.id, label: mailbox.name, description: mailbox.supportAddress });
  }
  return options;
}

/**
 * To, From, Subject and the message with its files, then what happens once
 * it's sent: the status, who it's assigned to and its tags. Everything is kept
 * as a draft until it's sent or discarded.
 */
export function NewConversationForm({ mailboxes }: { mailboxes: Mailbox[] }) {
  const { t } = useTranslation("inbox");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { canGoBack, goBack } = useAppBack();
  const startConversation = useStartConversation();
  const me = useCurrentAgent();
  const agents = useAgents();
  const tags = useTags();

  const [initialDraft] = useState(readNewConversationDraft);
  const [fields, setFields] = useState<Fields>(initialDraft);
  const [errors, setErrors] = useState<FieldErrors>(noErrors);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [filesHeldSend, setFilesHeldSend] = useState(false);
  const attachments = useMessageAttachments(initialDraft.attachments);
  const fileDrop = useFileDrop(addFiles);

  const mailboxId = fields.mailboxId ?? mailboxes[0].id;
  const activeAgents = agents.data?.filter((agent) => agent.status === "active") ?? [];
  const uploadedFiles = attachments.uploaded;
  const hasContent = fields.recipient !== null || fields.subject.trim() !== "" || fields.body.trim() !== "" || attachments.files.length > 0;

  useEffect(() => {
    saveNewConversationDraft({ ...fields, attachments: uploadedFiles });
  }, [fields, attachments.files]);

  /** Assigned to the agent writing it until they choose otherwise. */
  function chosenAssignee(): Assignee {
    if (fields.assignee) {
      return fields.assignee;
    }
    if (me.data) {
      return { kind: "agent", agentId: me.data.id };
    }
    return { kind: "none" };
  }

  function change(patch: Partial<Fields>) {
    setFields({ ...fields, ...patch });
  }

  function changeRecipient(recipient: PickedRecipient | null) {
    change({ recipient });
    setErrors({ ...errors, to: null });
  }

  function changeSubject(subject: string) {
    change({ subject });
    setErrors({ ...errors, subject: null });
  }

  function changeBody(body: string) {
    change({ body });
    setErrors({ ...errors, body: null });
  }

  function addFiles(files: File[]) {
    setFilesHeldSend(false);
    setErrors({ ...errors, body: null });
    attachments.add(files);
  }

  function insert(text: string) {
    const body = fields.body.trim() === "" ? text : `${fields.body}\n\n${text}`;
    changeBody(body);
  }

  function pickAssignee(value: string) {
    const choice = assigneeFromValue(value, activeAgents, t);
    if (choice) {
      change({ assignee: choice.assignee });
    }
  }

  function validate(): FieldErrors {
    const found: FieldErrors = { ...noErrors };
    if (!fields.recipient) {
      found.to = t("newConversation.errors.to");
    }
    if (fields.subject.trim() === "") {
      found.subject = t("newConversation.errors.subject");
    }
    if (fields.body.trim() === "" && attachments.files.length === 0) {
      found.body = t("newConversation.errors.body");
    }
    return found;
  }

  function firstErrorField(found: FieldErrors): string | null {
    if (found.to) {
      return fieldIds.to;
    }
    if (found.subject) {
      return fieldIds.subject;
    }
    if (found.body) {
      return fieldIds.body;
    }
    return null;
  }

  function filesProblem(): string | null {
    if (attachments.uploading) {
      return t("common:attachments.stillUploading");
    }
    if (attachments.failed) {
      return t("common:attachments.failedUploads");
    }
    return null;
  }

  /** Back to where the agent came from, or to the inbox when they arrived here directly. */
  function leave() {
    if (canGoBack) {
      goBack();
      return;
    }
    navigate("/inbox");
  }

  function send() {
    const found = validate();
    setErrors(found);
    const firstError = firstErrorField(found);
    if (firstError || !fields.recipient) {
      focusField(firstError ?? fieldIds.to);
      return;
    }
    const filesNotReady = filesProblem() !== null;
    setFilesHeldSend(filesNotReady);
    if (filesNotReady) {
      return;
    }
    const recipientName = fields.recipient.kind === "customer" ? fields.recipient.name : fields.recipient.email;
    startConversation.mutate(
      {
        to: recipientForApi(fields.recipient),
        mailboxId,
        subject: fields.subject.trim(),
        body: fields.body.trim(),
        attachmentIds: idsOf(uploadedFiles),
        status: fields.status,
        assignee: chosenAssignee(),
        tagIds: fields.tagIds,
      },
      {
        onSuccess: (ticket) => {
          clearNewConversationDraft();
          queryClient.setQueryData(keys.ticket(ticket.id), ticket);
          showToast(t("newConversation.sent", { name: recipientName }));
          navigate(ticketPath(ticket.id, ticket.status, ticket.snoozedUntil), { replace: true });
        },
      },
    );
  }

  function discard() {
    clearNewConversationDraft();
    setConfirmingDiscard(false);
    leave();
  }

  function askToDiscard() {
    if (hasContent) {
      setConfirmingDiscard(true);
      return;
    }
    discard();
  }

  useShortcut("ticket.send", send);
  useReplyInserter(insert);

  const sendError = errorMessage(startConversation.error, t("newConversation.sendFailed"));
  const filesError = filesHeldSend ? filesProblem() : null;

  return (
    <>
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <RecipientField id={fieldIds.to} label={t("newConversation.to")} value={fields.recipient} onChange={changeRecipient} error={errors.to} />
        <Select label={t("newConversation.from")} options={mailboxOptions(mailboxes)} value={mailboxId} onChange={(value) => change({ mailboxId: value })} />
        <TextInput
          id={fieldIds.subject}
          label={t("newConversation.subject")}
          required
          value={fields.subject}
          error={errors.subject}
          onChange={(event) => changeSubject(event.target.value)}
        />

        <div {...fileDrop.dropProps} className="relative flex flex-col gap-3">
          <DropOverlay visible={fileDrop.dragging} />
          <Textarea
            id={fieldIds.body}
            label={t("newConversation.message")}
            required
            rows={8}
            value={fields.body}
            error={errors.body}
            placeholder={t("newConversation.messagePlaceholder")}
            onChange={(event) => changeBody(event.target.value)}
          />
          <div className="flex items-center gap-1">
            <AttachButton onFiles={addFiles} />
            <SavedRepliesMenu onPick={insert} />
          </div>
          <p className="flex min-w-0 text-xs text-muted">
            <SignaturePreview />
          </p>
          <AttachmentTray attachments={attachments} />
          {filesError ? <InlineMessage tone="error">{filesError}</InlineMessage> : null}
        </div>

        <div className="grid grid-cols-1 gap-4 @xl:grid-cols-3">
          <Select
            label={t("newConversation.statusAfter")}
            options={statusOptions(t)}
            value={fields.status}
            onChange={(status: TicketStatus) => change({ status })}
          />
          <Select
            label={t("newConversation.assignee")}
            options={agentOptions(activeAgents, me.data?.id, t)}
            value={assigneeValue(chosenAssignee())}
            onChange={pickAssignee}
          />
          <MultiSelect
            label={t("ticket.tags")}
            options={tagOptions(tags.data ?? [])}
            values={fields.tagIds}
            placeholder={t("newConversation.noTags")}
            onChange={(tagIds: Id[]) => change({ tagIds })}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
          <Button onClick={askToDiscard} disabled={startConversation.isPending}>
            {t("newConversation.discard")}
          </Button>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            {sendError ? <InlineMessage tone="error">{sendError}</InlineMessage> : null}
            <Button type="submit" variant="primary" loading={startConversation.isPending}>
              {t("newConversation.send")}
            </Button>
          </div>
        </div>
      </form>
      <ConfirmDialog
        open={confirmingDiscard}
        onClose={() => setConfirmingDiscard(false)}
        onConfirm={discard}
        title={t("newConversation.discardTitle")}
        body={t("newConversation.discardBody")}
        confirmLabel={t("newConversation.discard")}
        danger
      />
    </>
  );
}

function idsOf(attachments: { id: Id }[]): Id[] {
  const ids: Id[] = [];
  for (const attachment of attachments) {
    ids.push(attachment.id);
  }
  return ids;
}
