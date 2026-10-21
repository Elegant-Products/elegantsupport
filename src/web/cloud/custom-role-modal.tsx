import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { Permission } from "../../shared/types";
import { ApiError } from "../api";
import { Button } from "../components/button";
import { TextInput } from "../components/fields";
import { Modal } from "../components/modal";
import { InlineMessage } from "../components/states";
import { useToast } from "../components/toast";
import { Checkbox } from "../components/toggles";
import { errorMessage, focusField } from "../lib/validation";
import { permissionGroups, type PermissionGroup } from "../screens/people/staff/roles";
import type { CustomRole } from "./api";
import { useSaveCustomRole } from "./queries";

const NAME_FIELD_ID = "custom-role-name";
const FORM_ID = "custom-role-form";
const NAME_MAX_LENGTH = 40;
const NAME_TAKEN = 409;

/** Creates a custom role, or edits one when `role` is given: a name and the permissions it grants. */
export function CustomRoleModal({ role, onClose }: { role: CustomRole | null; onClose: () => void }) {
  const { t } = useTranslation("cloud");
  const { showToast } = useToast();
  const saveCustomRole = useSaveCustomRole();
  const [name, setName] = useState(role?.name ?? "");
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
      { id: role?.id, name, permissions },
      {
        onSuccess: () => {
          showToast(isEditing ? t("customRoles.modal.updated") : t("customRoles.modal.created"));
          onClose();
        },
      },
    );
  }

  // "Name already used" belongs to the name field. Any other failure goes under the form.
  const apiError = saveCustomRole.isError ? errorMessage(saveCustomRole.error, t("common:states.saveFailed")) : null;
  const isNameTaken = saveCustomRole.error instanceof ApiError && saveCustomRole.error.status === NAME_TAKEN;
  const nameFieldError = nameError ?? (isNameTaken ? apiError : null);
  const formError = isNameTaken ? null : apiError;

  const title = isEditing ? t("customRoles.modal.editTitle") : t("customRoles.modal.newTitle");
  const submitLabel = isEditing ? t("common:actions.save") : t("customRoles.create");

  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button onClick={onClose}>{t("common:actions.cancel")}</Button>
          <Button type="submit" form={FORM_ID} variant="primary" loading={saveCustomRole.isPending}>
            {submitLabel}
          </Button>
        </>
      }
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
        <div className="flex flex-col gap-4">
          <p className="text-[13px] font-medium text-ink">{t("customRoles.modal.permissions")}</p>
          {permissionGroups.map((group) => (
            <PermissionGroupFields key={group.id} group={group} selected={permissions} onToggle={togglePermission} />
          ))}
          {permissionsError ? <InlineMessage tone="error">{permissionsError}</InlineMessage> : null}
        </div>
        {formError ? <InlineMessage tone="error">{formError}</InlineMessage> : null}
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
