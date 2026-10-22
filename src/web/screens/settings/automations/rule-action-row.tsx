import { useTranslation } from "react-i18next";
import type { AutomationAction } from "../../../../shared/types";
import { Select } from "../../../components/select";
import { priorityOptions, statusOptions, tagOptions } from "../../inbox/ticket-options";
import { actionKindOptions, assigneeFromValue, assigneeOptions, assigneeValue, blankAction, namedOptions } from "./rule-choices";
import type { RuleLookups } from "./rule-lookups";
import { picked, SentenceLine } from "./rule-row-parts";

export function actionFieldId(index: number): string {
  return `rule-action-${index}`;
}

interface ActionRowProps {
  index: number;
  word: string;
  action: AutomationAction;
  lookups: RuleLookups;
  problem: string | null;
  onChange: (action: AutomationAction) => void;
  /** Null for a rule's only action: a rule always does something. */
  onRemove: (() => void) | null;
}

/** "then [Assign to ▾] [Mei Tanaka ▾]": what to do, then to what. */
export function ActionRow({ index, word, action, lookups, problem, onChange, onRemove }: ActionRowProps) {
  const { t } = useTranslation("automations");
  return (
    <SentenceLine word={word} onRemove={onRemove ?? undefined} removeLabel={t("editor.removeAction", { number: index + 1 })}>
      <Select
        aria-label={t("editor.actionKind", { number: index + 1 })}
        options={actionKindOptions(t)}
        value={action.kind}
        onChange={(kind) => onChange(blankAction(kind))}
        fieldClassName="w-48 max-sm:flex-1"
      />
      <ActionValue id={actionFieldId(index)} action={action} lookups={lookups} problem={problem} onChange={onChange} />
    </SentenceLine>
  );
}

interface ActionValueProps {
  id: string;
  action: AutomationAction;
  lookups: RuleLookups;
  problem: string | null;
  onChange: (action: AutomationAction) => void;
}

const VALUE_CLASS = "min-w-44 flex-1 max-sm:basis-full";

function ActionValue({ id, action, lookups, problem, onChange }: ActionValueProps) {
  const { t } = useTranslation("automations");
  const label = t("editor.actionValue", { kind: t(`actions.${action.kind}.label`) });

  if (action.kind === "assign") {
    const isBlank = action.to.kind === "agent" && action.to.agentId === "";
    return (
      <Select
        id={id}
        aria-label={label}
        placeholder={t("editor.pickAssignee")}
        options={assigneeOptions(lookups, t)}
        value={isBlank ? null : assigneeValue(action.to)}
        error={problem}
        onChange={(chosen) => onChange({ ...action, to: assigneeFromValue(chosen) })}
        fieldClassName={VALUE_CLASS}
      />
    );
  }
  if (action.kind === "addTag") {
    return (
      <Select
        id={id}
        aria-label={label}
        placeholder={t("editor.pickTag")}
        options={tagOptions(lookups.tags)}
        value={picked(action.tagId)}
        error={problem}
        onChange={(tagId) => onChange({ ...action, tagId })}
        fieldClassName={VALUE_CLASS}
      />
    );
  }
  if (action.kind === "setPriority") {
    return (
      <Select
        id={id}
        aria-label={label}
        options={priorityOptions(t)}
        value={action.priority}
        onChange={(priority) => onChange({ ...action, priority })}
        fieldClassName={VALUE_CLASS}
      />
    );
  }
  if (action.kind === "setStatus") {
    return (
      <Select
        id={id}
        aria-label={label}
        options={statusOptions(t)}
        value={action.status}
        onChange={(status) => onChange({ ...action, status })}
        fieldClassName={VALUE_CLASS}
      />
    );
  }
  return (
    <Select
      id={id}
      aria-label={label}
      placeholder={t("editor.pickSavedReply")}
      options={namedOptions(lookups.savedReplies)}
      value={picked(action.savedReplyId)}
      error={problem}
      onChange={(savedReplyId) => onChange({ ...action, savedReplyId })}
      fieldClassName={VALUE_CLASS}
    />
  );
}
