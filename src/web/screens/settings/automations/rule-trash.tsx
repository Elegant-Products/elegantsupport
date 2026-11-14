import { useTranslation } from "react-i18next";
import { Workflow } from "lucide-react";
import type { AutomationRule } from "../../../../shared/types";
import type { TrashKindDisplay } from "../../../extensions";

/** Automation rules in Trash, registered in core.tsx. */

function RuleNameCell({ rule }: { rule: AutomationRule }) {
  const { t } = useTranslation("automations");
  return (
    <div className="flex min-w-0 flex-col">
      <span className="truncate font-medium text-ink">{rule.name}</span>
      <span className="truncate text-[13px] text-muted">{t(`triggers.${rule.trigger}.label`)}</span>
    </div>
  );
}

function RunCount({ rule }: { rule: AutomationRule }) {
  const { t } = useTranslation("automations");
  return <>{t("trash.runs", { count: rule.runCount })}</>;
}

export const automationRuleTrash: TrashKindDisplay<"automationRule"> = {
  kind: "automationRule",
  labelKey: "automations:trash.label",
  path: "automation-rules",
  permission: "manageSettings",
  icon: Workflow,
  emptyTitleKey: "automations:trash.empty",
  columns: [
    { labelKey: "automations:trash.rule", render: (rule) => <RuleNameCell rule={rule} /> },
    { labelKey: "automations:trash.runsColumn", render: (rule) => <RunCount rule={rule} /> },
  ],
  nameOf: (rule) => rule.name,
  openPath: () => "/settings/automations",
  order: 75,
};
