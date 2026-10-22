import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button, IconButton } from "../components/button";
import type { SlotProps } from "../extensions";
import { CustomRoleModal } from "./custom-role-modal";
import { DeleteCustomRoleDialog } from "./custom-role-delete-dialog";

/** Beside the title of People → Staff → Roles. Registered into the "people.roles.actions" slot. */
export function CreateRoleButton() {
  const { t } = useTranslation("cloud");
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <>
      <Button variant="primary" icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => setModalOpen(true)}>
        {t("customRoles.create")}
      </Button>
      {modalOpen ? <CustomRoleModal role={null} onClose={() => setModalOpen(false)} /> : null}
    </>
  );
}

/** Edit and Delete on a custom role's card. Registered into the "people.customRole.actions" slot. */
export function CustomRoleActions({ role, members }: SlotProps["people.customRole.actions"]) {
  const { t } = useTranslation("cloud");
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  return (
    <>
      <IconButton label={t("customRoles.edit", { name: role.name })} onClick={() => setEditOpen(true)}>
        <Pencil className="size-4" aria-hidden="true" />
      </IconButton>
      <IconButton label={t("customRoles.delete", { name: role.name })} onClick={() => setDeleteOpen(true)}>
        <Trash2 className="size-4" aria-hidden="true" />
      </IconButton>
      {editOpen ? <CustomRoleModal role={role} onClose={() => setEditOpen(false)} /> : null}
      {deleteOpen ? <DeleteCustomRoleDialog role={role} members={members} onClose={() => setDeleteOpen(false)} /> : null}
    </>
  );
}
