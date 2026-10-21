import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import type { Agent, AgentRole } from "../../../../shared/types";
import { useUpdateAgentRole } from "../../../api/queries";
import { Select, type SelectOption } from "../../../components/select";
import { useToast } from "../../../components/toast";
import type { OverrideProps } from "../../../extensions";
import { errorMessage } from "../../../lib/validation";
import { assignableRoleOptions } from "./roles";

/**
 * The Role dropdown in an agent's row. The open app offers Admin and Agent;
 * an extension can replace RoleSelect through the "people.agentRole"
 * override and reuse RoleField and fixedRoleOptions to add its own roles.
 */

/** The owner's role can't change, so the owner only sees Owner. Everyone else gets the roles you can give. */
export function fixedRoleOptions(agent: Agent, t: TFunction): SelectOption<AgentRole>[] {
  if (agent.role === "owner") {
    return [{ value: "owner", label: t("people:roleNames.owner") }];
  }
  return assignableRoleOptions(t);
}

interface RoleFieldProps<Value extends string> {
  agent: Agent;
  options: SelectOption<Value>[];
  value: Value;
  disabled: boolean;
  error: string | null;
  onChange: (value: Value) => void;
}

/** The dropdown itself, so every version of the role picker looks the same. */
export function RoleField<Value extends string>({ agent, options, value, disabled, error, onChange }: RoleFieldProps<Value>) {
  const { t } = useTranslation("people");
  return (
    <Select
      compact
      aria-label={t("agents.roleFor", { name: agent.name })}
      options={options}
      value={value}
      disabled={disabled}
      error={error}
      fieldClassName="w-36"
      onChange={onChange}
    />
  );
}

/** The open app's role picker: Admin or Agent. */
export function RoleSelect({ agent, canChange }: OverrideProps["people.agentRole"]) {
  const { t } = useTranslation("people");
  const { showToast } = useToast();
  const updateRole = useUpdateAgentRole();

  // While the change is saving, show the role that was picked.
  const roleBeingSaved = updateRole.isPending ? updateRole.variables.role : agent.role;
  const roleError = updateRole.isError ? errorMessage(updateRole.error, t("common:states.saveFailed")) : null;

  function changeRole(role: AgentRole) {
    updateRole.mutate({ agentId: agent.id, role }, { onSuccess: () => showToast(t("agents.roleUpdated", { name: agent.name })) });
  }

  return (
    <RoleField
      agent={agent}
      options={fixedRoleOptions(agent, t)}
      value={roleBeingSaved}
      disabled={!canChange || updateRole.isPending}
      error={roleError}
      onChange={changeRole}
    />
  );
}
