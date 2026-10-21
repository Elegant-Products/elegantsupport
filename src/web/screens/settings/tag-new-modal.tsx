import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { Tag, TagColor } from "../../../shared/types";
import { useCreateTag } from "../../api/queries";
import { TagChip } from "../../components/badges";
import { Button } from "../../components/button";
import { TextInput } from "../../components/fields";
import { Modal } from "../../components/modal";
import { InlineMessage } from "../../components/states";
import { useToast } from "../../components/toast";
import { errorMessage, focusField } from "../../lib/validation";
import { TagColorPicker } from "./tag-color-picker";

const NAME_FIELD_ID = "tag-name";
const FORM_ID = "new-tag-form";
const NAME_MAX_LENGTH = 30;

export function NewTagModal({ existingTags, onClose }: { existingTags: Tag[]; onClose: () => void }) {
  const { t } = useTranslation("settings");
  const { showToast } = useToast();
  const createTag = useCreateTag();
  const [name, setName] = useState("");
  const [color, setColor] = useState<TagColor>("claret");
  const [nameError, setNameError] = useState<string | undefined>(undefined);

  function findNameError(value: string): string | undefined {
    const trimmed = value.trim();
    if (trimmed === "") {
      return t("tags.modal.nameRequired");
    }
    const alreadyExists = existingTags.some((tag) => tag.name.toLowerCase() === trimmed.toLowerCase());
    if (alreadyExists) {
      return t("tags.modal.nameDuplicate", { name: trimmed });
    }
    return undefined;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const error = findNameError(name);
    setNameError(error);
    if (error) {
      focusField(NAME_FIELD_ID);
      return;
    }
    const trimmedName = name.trim();
    createTag.mutate(
      { name: trimmedName, color },
      {
        onSuccess: () => {
          showToast(t("tags.modal.created", { name: trimmedName }));
          onClose();
        },
      },
    );
  }

  const submitError = createTag.isError ? errorMessage(createTag.error, t("common:states.saveFailed")) : null;
  const previewName = name.trim() === "" ? t("tags.modal.namePlaceholder") : name.trim();

  return (
    <Modal
      open
      onClose={onClose}
      title={t("tags.modal.title")}
      footer={
        <>
          <Button onClick={onClose}>{t("common:actions.cancel")}</Button>
          <Button type="submit" form={FORM_ID} variant="primary" loading={createTag.isPending}>
            {t("tags.modal.submit")}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextInput
          id={NAME_FIELD_ID}
          label={t("tags.modal.name")}
          placeholder={t("tags.modal.namePlaceholder")}
          required
          maxLength={NAME_MAX_LENGTH}
          value={name}
          error={nameError}
          onChange={(event) => {
            setName(event.target.value);
            setNameError(undefined);
          }}
          onBlur={() => setNameError(findNameError(name))}
        />
        <TagColorPicker label={t("tags.modal.colour")} value={color} onChange={setColor} />
        <div className="flex items-center gap-3">
          <span className="text-[13px] text-muted">{t("tags.modal.preview")}</span>
          <TagChip name={previewName} color={color} />
        </div>
        {submitError ? <InlineMessage tone="error">{submitError}</InlineMessage> : null}
      </form>
    </Modal>
  );
}
