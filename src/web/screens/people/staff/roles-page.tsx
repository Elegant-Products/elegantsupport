import { useTranslation } from "react-i18next";
import type { Agent, AgentRole } from "../../../../shared/types";
import { useAgents } from "../../../api/queries";
import { Badge } from "../../../components/badges";
import { LoadingCard, Panel } from "../../../components/layout";
import { SectionPage } from "../../../components/section-layout";
import { SectionError } from "../../../components/states";
import { ExtensionSlot } from "../../../extensions";
import { PermissionList } from "./permission-list";
import { fixedRoles, permissionsForRole } from "./roles";

/**
 * People → Staff → Roles: Owner, Admin and Agent, and what each may do.
 * Extensions add their own sections below (the cloud edition's custom roles).
 */
export function RolesPage() {
  const { t } = useTranslation("people");
  return (
    <SectionPage title={t("roles.title")} description={t("roles.description")}>
      <FixedRoles />
      <ExtensionSlot name="people.roles" />
    </SectionPage>
  );
}

function countWithRole(agents: Agent[], role: AgentRole): number {
  let count = 0;
  for (const agent of agents) {
    if (agent.role === role) {
      count += 1;
    }
  }
  return count;
}

function FixedRoles() {
  const { t } = useTranslation("people");
  const agents = useAgents();

  if (agents.isError) {
    return <SectionError what={t("roles.what")} onRetry={() => void agents.refetch()} retrying={agents.isFetching} />;
  }
  if (!agents.data) {
    return <LoadingCard rows={6} />;
  }
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {fixedRoles.map((role) => (
        <RoleCard key={role} role={role} peopleCount={countWithRole(agents.data, role)} />
      ))}
    </div>
  );
}

function RoleCard({ role, peopleCount }: { role: AgentRole; peopleCount: number }) {
  const { t } = useTranslation("people");
  const roleName = t(`roleNames.${role}`);

  return (
    <Panel title={roleName} description={t(`roles.descriptions.${role}`)} actions={<Badge>{t("peopleCount", { count: peopleCount })}</Badge>}>
      <PermissionList allowed={permissionsForRole(role)} label={t("roles.permissionsLabel", { role: roleName })} />
    </Panel>
  );
}
