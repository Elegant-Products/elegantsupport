import { useTranslation } from "react-i18next";
import type { Id } from "../../shared/types";
import type { SelectOption } from "../components/select";
import { useToast } from "../components/toast";
import type { OverrideProps } from "../extensions";
import { errorMessage } from "../lib/validation";
import { fixedRoleOptions, RoleField } from "../screens/people/staff/role-select";
import type { CustomRole, CustomRoleAssignment } from "./api";
import { useChooseAgentRole, useCustomRoleAssignments, useCustomRoles } from "./queries";

/**
 * The Role dropdown on People → Staff → Agents in the cloud edition: Admin
 * and Agent, then every custom role. Registered as the "people.agentRole" override.
 */
export function CloudAgentRoleSelect({ agent, canChange }: OverrideProps["people.agentRole"]) {
  const { t } = useTranslation("cloud");
  const { showToast } = useToast();
  const customRoles = useCustomRoles();
  const assignments = useCustomRoleAssignments();
  const chooseRole = useChooseAgentRole();

  function options(): SelectOption[] {
    const fixedOptions: SelectOption[] = fixedRoleOptions(agent, t);
    if (agent.role === "owner" || !customRoles.data) {
      return fixedOptions;
    }
    return [...fixedOptions, ...customRoleOptions(customRoles.data, t("customRoles.optionDescription"))];
  }

  // While the change is saving, show the role that was picked.
  function shownValue(): string {
    if (chooseRole.isPending) {
      return chooseRole.variables.value;
    }
    const customRoleId = assignedRoleId(assignments.data, agent.id);
    if (customRoleId) {
      return customRoleId;
    }
    return agent.role;
  }

  function changeRole(value: string) {
    chooseRole.mutate({ agentId: agent.id, value }, { onSuccess: () => showToast(t("people:agents.roleUpdated", { name: agent.name })) });
  }

  const roleError = chooseRole.isError ? errorMessage(chooseRole.error, t("common:states.saveFailed")) : null;

  return (
    <RoleField
      agent={agent}
      options={options()}
      value={shownValue()}
      disabled={!canChange || chooseRole.isPending || assignments.isPending}
      error={roleError}
      onChange={changeRole}
    />
  );
}

function customRoleOptions(roles: CustomRole[], description: string): SelectOption[] {
  const options: SelectOption[] = [];
  for (const role of roles) {
    options.push({ value: role.id, label: role.name, description });
  }
  return options;
}

function assignedRoleId(assignments: CustomRoleAssignment[] | undefined, agentId: Id): Id | null {
  if (!assignments) {
    return null;
  }
  for (const assignment of assignments) {
    if (assignment.agentId === agentId) {
      return assignment.roleId;
    }
  }
  return null;
}
