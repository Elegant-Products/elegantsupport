import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button, IconButton } from "../components/button";
import { InlineMessage } from "../components/states";
import type { SlotProps } from "../extensions";
import { useTrashActions } from "../trash/use-trash-actions";
import { CustomRoleModal } from "./custom-role-modal";
import { RoleInUseDialog } from "./custom-role-in-use-dialog";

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

/**
 * Edit and Move to trash on a custom role's card. Registered into the "people.customRole.actions" slot.
 * A role somebody has can't go to Trash; the button says who has it instead.
 */
export function CustomRoleActions({ role, members }: SlotProps["people.customRole.actions"]) {
  const { t } = useTranslation("cloud");
  const trash = useTrashActions();
  const [editOpen, setEditOpen] = useState(false);
  const [inUseOpen, setInUseOpen] = useState(false);

  function moveToTrash() {
    if (members.length > 0) {
      setInUseOpen(true);
      return;
    }
    void trash.moveToTrash({ kind: "customRole", id: role.id, name: role.name });
  }

  return (
    <>
      {trash.error ? <InlineMessage tone="error">{trash.error}</InlineMessage> : null}
      <IconButton label={t("customRoles.edit", { name: role.name })} onClick={() => setEditOpen(true)}>
        <Pencil className="size-4" aria-hidden="true" />
      </IconButton>
      <IconButton label={t("trash:actions.moveNamed", { name: role.name })} onClick={moveToTrash} disabled={trash.isMoving}>
        <Trash2 className="size-4" aria-hidden="true" />
      </IconButton>
      {editOpen ? <CustomRoleModal role={role} onClose={() => setEditOpen(false)} /> : null}
      {inUseOpen ? <RoleInUseDialog role={role} members={members} onClose={() => setInUseOpen(false)} /> : null}
    </>
  );
}
