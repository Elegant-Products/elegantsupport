import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowUp, Pencil, Trash2 } from "lucide-react";
import type { AutomationRule } from "../../../../shared/types";
import { IconButton } from "../../../components/button";
import { Switch } from "../../../components/toggles";
import { relativeTime } from "../../../lib/format";
import type { RuleLookups } from "./rule-lookups";
import { ruleSentence } from "./rule-text";

interface RuleRowProps {
  rule: AutomationRule;
  /** 1 for the rule that runs first. */
  position: number;
  lookups: RuleLookups;
  isFirst: boolean;
  isLast: boolean;
  onToggle: (enabled: boolean) => void;
  onMove: (offset: -1 | 1) => void;
  onEdit: () => void;
  onTrash: () => void;
}

/** One rule: its switch, what it does in a sentence, how often it ran, and buttons to move, edit or trash it. */
export function RuleRow({ rule, position, lookups, isFirst, isLast, onToggle, onMove, onEdit, onTrash }: RuleRowProps) {
  const { t } = useTranslation("automations");

  function runStats(): string {
    if (rule.lastRunAt === null) {
      return t("rules.neverRan");
    }
    return t("rules.ran", { count: rule.runCount, when: relativeTime(rule.lastRunAt, t) });
  }

  const description = (
    <>
      <span className="block">{ruleSentence(rule, lookups, t)}</span>
      <span className="mt-1 block text-xs">{runStats()}</span>
    </>
  );

  return (
    <li className="flex items-start gap-3 px-4 py-3 @max-lg:flex-col">
      <span className="w-5 shrink-0 pt-0.5 text-[13px] text-muted tabular-nums @max-lg:hidden" aria-hidden="true">
        {position}
      </span>
      <div className="min-w-0 flex-1 @max-lg:w-full">
        <Switch checked={rule.enabled} onChange={onToggle} label={rule.name} description={description} />
      </div>
      <div className="flex shrink-0 items-center gap-1 @max-lg:self-end">
        <IconButton label={t("rules.moveUp", { name: rule.name })} disabled={isFirst} onClick={() => onMove(-1)}>
          <ArrowUp className="size-4" aria-hidden="true" />
        </IconButton>
        <IconButton label={t("rules.moveDown", { name: rule.name })} disabled={isLast} onClick={() => onMove(1)}>
          <ArrowDown className="size-4" aria-hidden="true" />
        </IconButton>
        <IconButton label={t("rules.edit", { name: rule.name })} onClick={onEdit}>
          <Pencil className="size-4" aria-hidden="true" />
        </IconButton>
        <IconButton label={t("trash:actions.moveNamed", { name: rule.name })} onClick={onTrash}>
          <Trash2 className="size-4" aria-hidden="true" />
        </IconButton>
      </div>
    </li>
  );
}
