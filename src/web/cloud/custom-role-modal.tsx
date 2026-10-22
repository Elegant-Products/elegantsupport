import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { Permission, Role } from "../../shared/types";
import { Textarea, TextInput } from "../components/fields";
import { FormModalFooter, Modal } from "../components/modal";
import { InlineMessage } from "../components/states";
import { useToast } from "../components/toast";
import { Checkbox } from "../components/toggles";
import { focusField, splitSaveError } from "../lib/validation";
import { permissionGroups, type PermissionGroup } from "../screens/people/staff/roles";
import { useSaveCustomRole } from "./queries";

const NAME_FIELD_ID = "custom-role-name";
const FORM_ID = "custom-role-form";
const NAME_MAX_LENGTH = 40;
const DESCRIPTION_MAX_LENGTH = 140;
const NAME_TAKEN = 409;

/** Creates a custom role, or edits one when `role` is given: a name, an optional description and the permissions it grants. */
export function CustomRoleModal({ role, onClose }: { role: Role | null; onClose: () => void }) {
  const { t } = useTranslation("cloud");
  const { showToast } = useToast();
  const saveCustomRole = useSaveCustomRole();
  const [name, setName] = useState(role?.name ?? "");
  const [description, setDescription] = useState(role?.description ?? "");
  const [permissions, setPermissions] = useState<Permission[]>(role?.permissions ?? []);
  const [nameError, setNameError] = useState<string | undefined>(undefined);
  const [permissionsError, setPermissionsError] = useState<string | null>(null);

  const isEditing = role !== null;

  function findNameError(value: string): string | undefined {
    if (value.trim() === "") {
      return t("customRoles.modal.nameRequired");
    }
    return undefined;
  }

  function changeName(value: string) {
    setName(value);
    setNameError(undefined);
    saveCustomRole.reset();
  }

  function togglePermission(permission: Permission, checked: boolean) {
    setPermissionsError(null);
    if (checked) {
      setPermissions([...permissions, permission]);
      return;
    }
    setPermissions(permissions.filter((item) => item !== permission));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const nextNameError = findNameError(name);
    const nextPermissionsError = permissions.length === 0 ? t("customRoles.modal.permissionsRequired") : null;
    setNameError(nextNameError);
    setPermissionsError(nextPermissionsError);
    if (nextNameError) {
      focusField(NAME_FIELD_ID);
      return;
    }
    if (nextPermissionsError) {
      return;
    }
    saveCustomRole.mutate(
      { id: role?.id, name, description, permissions },
      {
        onSuccess: () => {
          showToast(isEditing ? t("customRoles.modal.updated") : t("customRoles.modal.created"));
          onClose();
        },
      },
    );
  }

  // "Name already used" belongs to the name field. Any other failure goes under the form.
  const saveError = splitSaveError(saveCustomRole.error, NAME_TAKEN, t("common:states.saveFailed"));
  const nameFieldError = nameError ?? saveError.fieldError;

  const title = isEditing ? t("customRoles.modal.editTitle") : t("customRoles.modal.newTitle");
  const submitLabel = isEditing ? t("common:actions.save") : t("customRoles.create");

  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={<FormModalFooter formId={FORM_ID} submitLabel={submitLabel} loading={saveCustomRole.isPending} onCancel={onClose} />}
    >
      <form id={FORM_ID} noValidate onSubmit={submit} className="flex flex-col gap-5">
        <TextInput
          id={NAME_FIELD_ID}
          label={t("customRoles.modal.name")}
          placeholder={t("customRoles.modal.namePlaceholder")}
          required
          maxLength={NAME_MAX_LENGTH}
          value={name}
          error={nameFieldError}
          onChange={(event) => changeName(event.target.value)}
          onBlur={() => setNameError(findNameError(name))}
        />
        <Textarea
          label={t("customRoles.modal.description")}
          placeholder={t("customRoles.modal.descriptionPlaceholder")}
          rows={3}
          maxLength={DESCRIPTION_MAX_LENGTH}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
        <div className="flex flex-col gap-4">
          <p className="text-[13px] font-medium text-ink">{t("customRoles.modal.permissions")}</p>
          {permissionGroups.map((group) => (
            <PermissionGroupFields key={group.id} group={group} selected={permissions} onToggle={togglePermission} />
          ))}
          {permissionsError ? <InlineMessage tone="error">{permissionsError}</InlineMessage> : null}
        </div>
        {saveError.formError ? <InlineMessage tone="error">{saveError.formError}</InlineMessage> : null}
      </form>
    </Modal>
  );
}

interface PermissionGroupFieldsProps {
  group: PermissionGroup;
  selected: Permission[];
  onToggle: (permission: Permission, checked: boolean) => void;
}

function PermissionGroupFields({ group, selected, onToggle }: PermissionGroupFieldsProps) {
  const { t } = useTranslation("cloud");
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-[13px] text-muted">{t(`people:permissionGroups.${group.id}`)}</legend>
      {group.permissions.map((permission) => (
        <Checkbox
          key={permission}
          label={t(`people:permissions.${permission}`)}
          checked={selected.includes(permission)}
          onChange={(checked) => onToggle(permission, checked)}
        />
      ))}
    </fieldset>
  );
}
