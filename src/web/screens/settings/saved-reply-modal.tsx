import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { SavedReply } from "../../../shared/types";
import { useSaveSavedReply } from "../../api/queries";
import { Button } from "../../components/button";
import { Textarea, TextInput } from "../../components/fields";
import { Modal } from "../../components/modal";
import { InlineMessage } from "../../components/states";
import { useToast } from "../../components/toast";
import { errorMessage, focusFirstError, hasErrors } from "../../lib/validation";

type ReplyField = "name" | "body";
type ReplyErrors = Partial<Record<ReplyField, string>>;

const FIELD_IDS: Record<ReplyField, string> = {
  name: "saved-reply-name",
  body: "saved-reply-body",
};
const FIELDS = Object.keys(FIELD_IDS) as ReplyField[];
const FORM_ID = "saved-reply-form";
const NAME_MAX_LENGTH = 60;
const BODY_MAX_LENGTH = 2000;

/** Creates a saved reply, or edits one when `reply` is given. */
export function SavedReplyModal({ reply, onClose }: { reply: SavedReply | null; onClose: () => void }) {
  const { t } = useTranslation("settings");
  const { showToast } = useToast();
  const saveSavedReply = useSaveSavedReply();
  const [values, setValues] = useState({ name: reply?.name ?? "", body: reply?.body ?? "" });
  const [errors, setErrors] = useState<ReplyErrors>({});

  function findError(field: ReplyField, value: string): string | undefined {
    if (value.trim() !== "") {
      return undefined;
    }
    if (field === "name") {
      return t("savedReplies.modal.nameRequired");
    }
    return t("savedReplies.modal.bodyRequired");
  }

  function changeValue(field: ReplyField, value: string) {
    setValues({ ...values, [field]: value });
    setErrors({ ...errors, [field]: undefined });
  }

  function checkField(field: ReplyField) {
    setErrors({ ...errors, [field]: findError(field, values[field]) });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const nextErrors: ReplyErrors = {};
    for (const field of FIELDS) {
      nextErrors[field] = findError(field, values[field]);
    }
    setErrors(nextErrors);
    if (hasErrors(nextErrors)) {
      focusFirstError(FIELD_IDS, nextErrors);
      return;
    }
    const isEditing = reply !== null;
    saveSavedReply.mutate(
      { id: reply?.id, name: values.name.trim(), body: values.body.trim() },
      {
        onSuccess: () => {
          showToast(isEditing ? t("savedReplies.modal.updated") : t("savedReplies.modal.created"));
          onClose();
        },
      },
    );
  }

  const submitError = saveSavedReply.isError ? errorMessage(saveSavedReply.error, t("common:states.saveFailed")) : null;
  const title = reply ? t("savedReplies.modal.editTitle") : t("savedReplies.modal.newTitle");
  const submitLabel = reply ? t("common:actions.save") : t("savedReplies.modal.create");

  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      width="wide"
      footer={
        <>
          <Button onClick={onClose}>{t("common:actions.cancel")}</Button>
          <Button type="submit" form={FORM_ID} variant="primary" loading={saveSavedReply.isPending}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextInput
          id={FIELD_IDS.name}
          label={t("savedReplies.modal.name")}
          placeholder={t("savedReplies.modal.namePlaceholder")}
          required
          maxLength={NAME_MAX_LENGTH}
          value={values.name}
          error={errors.name}
          onChange={(event) => changeValue("name", event.target.value)}
          onBlur={() => checkField("name")}
        />
        <Textarea
          id={FIELD_IDS.body}
          label={t("savedReplies.modal.body")}
          required
          rows={8}
          maxLength={BODY_MAX_LENGTH}
          value={values.body}
          error={errors.body}
          onChange={(event) => changeValue("body", event.target.value)}
          onBlur={() => checkField("body")}
        />
        {submitError ? <InlineMessage tone="error">{submitError}</InlineMessage> : null}
      </form>
    </Modal>
  );
}
