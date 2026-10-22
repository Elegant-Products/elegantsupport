import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus, Workflow } from "lucide-react";
import type { AutomationRule, Id } from "../../../../shared/types";
import { useAutomationRules, useReorderRules, useSetRuleEnabled } from "../../../api/automation-queries";
import { Button } from "../../../components/button";
import { LoadingCard, Panel } from "../../../components/layout";
import { EmptyState, InlineMessage, SectionError } from "../../../components/states";
import { errorMessage } from "../../../lib/validation";
import { useOpenOnNewParam } from "../../../lib/use-open-on-new-param";
import { useTrashActions } from "../../../trash/use-trash-actions";
import { RuleModal } from "./rule-modal";
import { RuleRow } from "./rule-row";
import { useRuleLookups, type RuleLookups } from "./rule-lookups";

/** The Rules part of Settings → Automations: the rules in the order they run, each with its switch. */
export function RulesSection() {
  const { t } = useTranslation("automations");
  const rules = useAutomationRules();
  const lookups = useRuleLookups();

  function retry() {
    void rules.refetch();
    lookups.refetch();
  }

  if (rules.isError || lookups.isError) {
    return <SectionError what={t("rules.title")} onRetry={retry} retrying={rules.isFetching || lookups.isFetching} />;
  }
  if (!rules.data || !lookups.data) {
    return <LoadingCard rows={3} />;
  }
  return <RulesPanel rules={rules.data} lookups={lookups.data} />;
}

/** The rule list with one rule moved: `offset` -1 moves it up, 1 down. */
function movedIds(rules: AutomationRule[], index: number, offset: number): Id[] {
  const ids = rules.map((rule) => rule.id);
  const [moving] = ids.splice(index, 1);
  ids.splice(index + offset, 0, moving);
  return ids;
}

function RulesPanel({ rules, lookups }: { rules: AutomationRule[]; lookups: RuleLookups }) {
  const { t } = useTranslation("automations");
  const [modalOpen, setModalOpen] = useState(false);
  const [ruleToEdit, setRuleToEdit] = useState<AutomationRule | null>(null);
  const setEnabled = useSetRuleEnabled();
  const reorder = useReorderRules();
  const trash = useTrashActions();

  function openNewRule() {
    setRuleToEdit(null);
    setModalOpen(true);
  }

  useOpenOnNewParam(openNewRule);

  function openEditRule(rule: AutomationRule) {
    setRuleToEdit(rule);
    setModalOpen(true);
  }

  const newButton = (
    <Button variant="primary" size="small" icon={<Plus className="size-4" aria-hidden="true" />} onClick={openNewRule}>
      {t("rules.new")}
    </Button>
  );
  const listError = errorMessage(setEnabled.error ?? reorder.error, t("common:states.saveFailed")) ?? trash.error;

  return (
    <Panel title={t("rules.title")} description={t("rules.description")} actions={rules.length > 0 ? newButton : undefined}>
      {rules.length === 0 ? (
        <EmptyState icon={<Workflow className="size-5" aria-hidden="true" />} title={t("rules.empty.title")} body={t("rules.empty.body")} action={newButton} />
      ) : null}
      {listError ? <InlineMessage tone="error">{listError}</InlineMessage> : null}
      {rules.length > 0 ? (
        <ol className="flex flex-col divide-y divide-line rounded-control border border-line">
          {rules.map((rule, index) => (
            <RuleRow
              key={rule.id}
              rule={rule}
              position={index + 1}
              lookups={lookups}
              isFirst={index === 0}
              isLast={index === rules.length - 1}
              onToggle={(enabled) => setEnabled.mutate({ ...rule, enabled })}
              onMove={(offset) => reorder.mutate(movedIds(rules, index, offset))}
              onEdit={() => openEditRule(rule)}
              onTrash={() => void trash.moveToTrash({ kind: "automationRule", id: rule.id, name: rule.name })}
            />
          ))}
        </ol>
      ) : null}
      {modalOpen ? <RuleModal rule={ruleToEdit} lookups={lookups} onClose={() => setModalOpen(false)} /> : null}
    </Panel>
  );
}
