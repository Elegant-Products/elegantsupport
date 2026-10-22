import { useTranslation } from "react-i18next";
import type { Agent, Role } from "../../../../shared/types";
import { useAgents, useRoles } from "../../../api/queries";
import { Badge } from "../../../components/badges";
import { LoadingCard, Panel } from "../../../components/layout";
import { SectionPage } from "../../../components/section-layout";
import { SectionError } from "../../../components/states";
import { ExtensionSlot } from "../../../extensions";
import { PermissionList } from "./permission-list";
import { agentsWithRole, roleDescription, roleLabel } from "./roles";

/**
 * People → Staff → Roles: every role the workspace has and what each may do.
 * Owner, Admin and Agent come first, then any custom roles. The cloud edition
 * adds the buttons that create and edit custom roles and move them to Trash.
 */
export function RolesPage() {
  const { t } = useTranslation("people");
  return (
    <SectionPage title={t("roles.title")} description={t("roles.description")} actions={<ExtensionSlot name="people.roles.actions" />}>
      <RoleCards />
    </SectionPage>
  );
}

function RoleCards() {
  const { t } = useTranslation("people");
  const roles = useRoles();
  const agents = useAgents();

  function retry() {
    void roles.refetch();
    void agents.refetch();
  }

  if (roles.isError || agents.isError) {
    return <SectionError what={t("roles.what")} onRetry={retry} retrying={roles.isFetching || agents.isFetching} />;
  }
  if (!roles.data || !agents.data) {
    return <LoadingCard rows={6} />;
  }
  return (
    <div className="grid gap-4 @xl:grid-cols-2 @3xl:grid-cols-3">
      {roles.data.map((role) => (
        <RoleCard key={role.id} role={role} members={agentsWithRole(agents.data, role.id)} />
      ))}
    </div>
  );
}

function RoleCard({ role, members }: { role: Role; members: Agent[] }) {
  const { t } = useTranslation("people");
  const name = roleLabel(role, t);

  const actions = (
    <>
      <Badge>{t("peopleCount", { count: members.length })}</Badge>
      {role.builtIn ? null : <ExtensionSlot name="people.customRole.actions" role={role} members={members} />}
    </>
  );

  return (
    <Panel title={name} description={roleDescription(role, t)} actions={actions}>
      <PermissionList allowed={role.permissions} label={t("roles.permissionsLabel", { role: name })} />
    </Panel>
  );
}
