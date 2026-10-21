import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { Badge } from "../components/badges";
import { Button, IconButton } from "../components/button";
import { Panel } from "../components/layout";
import { EmptyState, SectionError, SkeletonRows } from "../components/states";
import { allPermissions } from "../screens/people/staff/roles";
import type { CustomRole } from "./api";
import { CustomRoleModal } from "./custom-role-modal";
import { DeleteCustomRoleDialog } from "./custom-role-delete-dialog";
import { useCustomRoles } from "./queries";

/** People → Staff → Roles, below the fixed roles: roles the workspace defines itself. Registered into the "people.roles" slot. */
export function CustomRolesPanel() {
  const { t } = useTranslation("cloud");
  const customRoles = useCustomRoles();
  const [modalOpen, setModalOpen] = useState(false);
  const [roleToEdit, setRoleToEdit] = useState<CustomRole | null>(null);
  const [roleToDelete, setRoleToDelete] = useState<CustomRole | null>(null);

  function openNewRole() {
    setRoleToEdit(null);
    setModalOpen(true);
  }

  function openEditRole(role: CustomRole) {
    setRoleToEdit(role);
    setModalOpen(true);
  }

  function renderBody() {
    if (customRoles.isError) {
      return <SectionError what={t("customRoles.what")} onRetry={() => void customRoles.refetch()} retrying={customRoles.isFetching} />;
    }
    if (!customRoles.data) {
      return <SkeletonRows rows={2} />;
    }
    if (customRoles.data.length === 0) {
      return (
        <EmptyState
          icon={<ShieldCheck className="size-5" aria-hidden="true" />}
          title={t("customRoles.empty.title")}
          body={t("customRoles.empty.body")}
          action={
            <Button variant="primary" onClick={openNewRole}>
              {t("customRoles.empty.action")}
            </Button>
          }
        />
      );
    }
    return <CustomRoleList roles={customRoles.data} onEdit={openEditRole} onDelete={setRoleToDelete} />;
  }

  const createButton = (
    <Button size="small" icon={<Plus className="size-4" aria-hidden="true" />} onClick={openNewRole}>
      {t("customRoles.create")}
    </Button>
  );

  return (
    <Panel title={t("customRoles.title")} description={t("customRoles.description")} actions={createButton}>
      {renderBody()}
      {modalOpen ? <CustomRoleModal role={roleToEdit} onClose={() => setModalOpen(false)} /> : null}
      {roleToDelete ? <DeleteCustomRoleDialog role={roleToDelete} onClose={() => setRoleToDelete(null)} /> : null}
    </Panel>
  );
}

interface CustomRoleListProps {
  roles: CustomRole[];
  onEdit: (role: CustomRole) => void;
  onDelete: (role: CustomRole) => void;
}

function CustomRoleList({ roles, onEdit, onDelete }: CustomRoleListProps) {
  return (
    <ul className="divide-y divide-line">
      {roles.map((role) => (
        <CustomRoleItem key={role.id} role={role} onEdit={() => onEdit(role)} onDelete={() => onDelete(role)} />
      ))}
    </ul>
  );
}

function CustomRoleItem({ role, onEdit, onDelete }: { role: CustomRole; onEdit: () => void; onDelete: () => void }) {
  const { t } = useTranslation("cloud");

  return (
    <li className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-ink">{role.name}</span>
          <Badge>{t("people:peopleCount", { count: role.memberCount })}</Badge>
        </div>
        <PermissionSummary role={role} />
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <IconButton label={t("customRoles.edit", { name: role.name })} onClick={onEdit}>
          <Pencil className="size-4" aria-hidden="true" />
        </IconButton>
        <IconButton label={t("customRoles.delete", { name: role.name })} onClick={onDelete}>
          <Trash2 className="size-4" aria-hidden="true" />
        </IconButton>
      </div>
    </li>
  );
}

/** "5 of 7 permissions", then the ones the role has, in the order they're listed everywhere else. */
function PermissionSummary({ role }: { role: CustomRole }) {
  const { t } = useTranslation("cloud");
  const everyPermission = allPermissions();
  const labels: string[] = [];
  for (const permission of everyPermission) {
    if (role.permissions.includes(permission)) {
      labels.push(t(`people:permissions.${permission}`));
    }
  }

  if (labels.length === 0) {
    return <p className="text-[13px] text-muted">{t("customRoles.noPermissions")}</p>;
  }
  return (
    <p className="text-[13px] text-muted">
      <span className="text-text">{t("customRoles.summary", { count: labels.length, total: everyPermission.length })}: </span>
      {labels.join(", ")}
    </p>
  );
}
