import { useTranslation } from "react-i18next";
import { Workflow } from "lucide-react";
import type { AutomationRule } from "../../../../shared/types";
import { DetailList } from "../../../components/layout";
import { SectionError, SkeletonRows } from "../../../components/states";
import type { TrashKindDisplay } from "../../../extensions";
import { useRuleLookups } from "./rule-lookups";
import { ruleRunStats, ruleSentence } from "./rule-text";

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

/** What the rule does, written out as in the rule list, and whether it is on. */
function RuleDetails({ rule }: { rule: AutomationRule }) {
  const { t } = useTranslation("automations");
  const lookups = useRuleLookups();
  if (lookups.isError) {
    return <SectionError what={t("trash.rule")} onRetry={lookups.refetch} retrying={lookups.isFetching} />;
  }
  if (!lookups.data) {
    return <SkeletonRows rows={3} />;
  }
  const items = [
    { label: t("trash.rule"), value: ruleSentence(rule, lookups.data, t) },
    { label: t("trash:details.onceRestored"), value: rule.enabled ? t("trash:details.on") : t("trash:details.off") },
    { label: t("trash.runsColumn"), value: ruleRunStats(rule, t) },
  ];
  return <DetailList items={items} />;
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
  trashDetails: { noticeKey: "trash:notice.automationRule", render: (rule) => <RuleDetails rule={rule} /> },
  order: 75,
};
