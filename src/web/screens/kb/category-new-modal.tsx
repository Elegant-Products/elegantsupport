import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { BookOpen, ClipboardList, FlaskConical, KeyRound, Plug, Rocket, ShoppingCart, type LucideIcon } from "lucide-react";
import { CATEGORY_DESCRIPTION_MAX_LENGTH, CATEGORY_NAME_MAX_LENGTH, KB_CATEGORY_ICONS } from "../../../shared/knowledge-base";
import type { KbCategory, KbCategoryIcon } from "../../../shared/types";
import { useCreateKbCategory } from "../../api/queries";
import { Textarea, TextInput } from "../../components/fields";
import { FormModalFooter, Modal } from "../../components/modal";
import { Select, type SelectOption } from "../../components/select";
import { InlineMessage } from "../../components/states";
import { useToast } from "../../components/toast";
import { errorMessage, focusField } from "../../lib/validation";

const NAME_FIELD_ID = "category-name";
const FORM_ID = "new-category-form";

/** The same pictures the help centre shows on a category's card (worker/help-centre/ui.tsx). */
const categoryIcons: Record<KbCategoryIcon, LucideIcon> = {
  book: BookOpen,
  rocket: Rocket,
  key: KeyRound,
  form: ClipboardList,
  cart: ShoppingCart,
  plug: Plug,
  flask: FlaskConical,
};

interface NewCategoryModalProps {
  existingCategories: KbCategory[];
  onClose: () => void;
  onCreated: (category: KbCategory) => void;
}

/** New category: a name, an optional description and an icon. It starts private on the help centre. */
export function NewCategoryModal({ existingCategories, onClose, onCreated }: NewCategoryModalProps) {
  const { t } = useTranslation("kb");
  const { showToast } = useToast();
  const createCategory = useCreateKbCategory();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState<KbCategoryIcon>("book");
  const [nameError, setNameError] = useState<string | undefined>(undefined);

  const iconOptions: SelectOption<KbCategoryIcon>[] = [];
  for (const iconName of KB_CATEGORY_ICONS) {
    const IconPicture = categoryIcons[iconName];
    iconOptions.push({
      value: iconName,
      label: t(`categoryModal.icons.${iconName}`),
      icon: <IconPicture className="size-4" aria-hidden="true" />,
    });
  }

  function findNameError(value: string): string | undefined {
    const trimmed = value.trim();
    if (trimmed === "") {
      return t("categoryModal.nameRequired");
    }
    const alreadyExists = existingCategories.some((category) => category.name.toLowerCase() === trimmed.toLowerCase());
    if (alreadyExists) {
      return t("categoryModal.nameDuplicate", { name: trimmed });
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
    createCategory.mutate(
      { name: name.trim(), description: description.trim(), icon },
      {
        onSuccess: (category) => {
          showToast(t("categoryModal.created", { name: category.name }));
          onCreated(category);
        },
      },
    );
  }

  const submitError = errorMessage(createCategory.error, t("common:states.saveFailed"));
  const hasUnsavedInput = name.trim() !== "" || description.trim() !== "";

  return (
    <Modal
      open
      onClose={onClose}
      hasUnsavedInput={hasUnsavedInput}
      title={t("categoryModal.title")}
      footer={<FormModalFooter formId={FORM_ID} submitLabel={t("categoryModal.submit")} loading={createCategory.isPending} onCancel={onClose} />}
    >
      <form id={FORM_ID} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextInput
          id={NAME_FIELD_ID}
          label={t("categoryModal.name")}
          placeholder={t("categoryModal.namePlaceholder")}
          required
          maxLength={CATEGORY_NAME_MAX_LENGTH}
          value={name}
          error={nameError}
          onChange={(event) => {
            setName(event.target.value);
            setNameError(undefined);
          }}
          onBlur={() => setNameError(findNameError(name))}
        />
        <Textarea
          label={t("categoryModal.description")}
          hint={t("categoryModal.descriptionHint")}
          maxLength={CATEGORY_DESCRIPTION_MAX_LENGTH}
          rows={3}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
        <Select label={t("categoryModal.icon")} options={iconOptions} value={icon} onChange={setIcon} />
        <p className="text-[13px] text-muted">{t("categoryModal.privateNote")}</p>
        {submitError ? <InlineMessage tone="error">{submitError}</InlineMessage> : null}
      </form>
    </Modal>
  );
}
