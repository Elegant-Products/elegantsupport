import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import type { Agent, Id, Role } from "../../../../shared/types";
import { useUpdateAgentRole } from "../../../api/queries";
import { Select, type SelectOption } from "../../../components/select";
import { useToast } from "../../../components/toast";
import { errorMessage } from "../../../lib/validation";
import { OWNER_ROLE_ID } from "../../../../shared/roles";
import { assignableRoleOptions, roleOption } from "./roles";

/** The owner's role can't change, so the owner's dropdown holds only Owner. Everyone else gets the roles you can give. */
function optionsFor(agent: Agent, roles: Role[], t: TFunction): SelectOption[] {
  if (agent.roleId !== OWNER_ROLE_ID) {
    return assignableRoleOptions(roles, t);
  }
  const options: SelectOption[] = [];
  for (const role of roles) {
    if (role.id === OWNER_ROLE_ID) {
      options.push(roleOption(role, t));
    }
  }
  return options;
}

interface RoleSelectProps {
  agent: Agent;
  roles: Role[];
  canChange: boolean;
}

/** The Role dropdown in an agent's row: every role the workspace has, except Owner. */
export function RoleSelect({ agent, roles, canChange }: RoleSelectProps) {
  const { t } = useTranslation("people");
  const { showToast } = useToast();
  const updateRole = useUpdateAgentRole();

  // While the change is saving, show the role that was picked.
  const roleBeingSaved = updateRole.isPending ? updateRole.variables.roleId : agent.roleId;
  const roleError = errorMessage(updateRole.error, t("common:states.saveFailed"));

  function changeRole(roleId: Id) {
    updateRole.mutate({ agentId: agent.id, roleId }, { onSuccess: () => showToast(t("agents.roleUpdated", { name: agent.name })) });
  }

  return (
    <Select
      compact
      aria-label={t("agents.roleFor", { name: agent.name })}
      options={optionsFor(agent, roles, t)}
      value={roleBeingSaved}
      disabled={!canChange || updateRole.isPending}
      error={roleError}
      fieldClassName="w-36"
      onChange={changeRole}
    />
  );
}
