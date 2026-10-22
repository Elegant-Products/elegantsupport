import { useTranslation } from "react-i18next";
import type { AutomationCondition } from "../../../../shared/types";
import { TextInput } from "../../../components/fields";
import { Select } from "../../../components/select";
import { blankCondition, businessHoursOptions, channelOptions, conditionKindOptions, namedOptions } from "./rule-choices";
import type { RuleLookups } from "./rule-lookups";
import { picked, SentenceLine } from "./rule-row-parts";

export function conditionFieldId(index: number): string {
  return `rule-condition-${index}`;
}

interface ConditionRowProps {
  index: number;
  word: string;
  condition: AutomationCondition;
  lookups: RuleLookups;
  problem: string | null;
  onChange: (condition: AutomationCondition) => void;
  onRemove: () => void;
}

/** "and [Mailbox is ▾] [Billing ▾]": what to check, then what it should be. */
export function ConditionRow({ index, word, condition, lookups, problem, onChange, onRemove }: ConditionRowProps) {
  const { t } = useTranslation("automations");
  return (
    <SentenceLine word={word} onRemove={onRemove} removeLabel={t("editor.removeCondition", { number: index + 1 })}>
      <Select
        aria-label={t("editor.conditionKind", { number: index + 1 })}
        options={conditionKindOptions(t)}
        value={condition.kind}
        onChange={(kind) => onChange(blankCondition(kind))}
        fieldClassName="w-48 max-sm:flex-1"
      />
      <ConditionValue id={conditionFieldId(index)} condition={condition} lookups={lookups} problem={problem} onChange={onChange} />
    </SentenceLine>
  );
}

interface ConditionValueProps {
  id: string;
  condition: AutomationCondition;
  lookups: RuleLookups;
  problem: string | null;
  onChange: (condition: AutomationCondition) => void;
}

const VALUE_CLASS = "min-w-44 flex-1 max-sm:basis-full";

function ConditionValue({ id, condition, lookups, problem, onChange }: ConditionValueProps) {
  const { t } = useTranslation("automations");
  const label = t("editor.conditionValue", { kind: t(`conditions.${condition.kind}.label`) });

  if (condition.kind === "mailbox") {
    return (
      <Select
        id={id}
        aria-label={label}
        placeholder={t("editor.pickMailbox")}
        options={namedOptions(lookups.mailboxes)}
        value={picked(condition.mailboxId)}
        error={problem}
        onChange={(mailboxId) => onChange({ ...condition, mailboxId })}
        fieldClassName={VALUE_CLASS}
      />
    );
  }
  if (condition.kind === "channel") {
    return (
      <Select
        id={id}
        aria-label={label}
        options={channelOptions(t)}
        value={condition.channel}
        onChange={(channel) => onChange({ ...condition, channel })}
        fieldClassName={VALUE_CLASS}
      />
    );
  }
  if (condition.kind === "tag") {
    return (
      <Select
        id={id}
        aria-label={label}
        placeholder={t("editor.pickTag")}
        options={namedOptions(lookups.tags)}
        value={picked(condition.tagId)}
        error={problem}
        onChange={(tagId) => onChange({ ...condition, tagId })}
        fieldClassName={VALUE_CLASS}
      />
    );
  }
  if (condition.kind === "subjectContains") {
    return (
      <TextInput
        id={id}
        aria-label={label}
        placeholder={t("editor.subjectPlaceholder")}
        maxLength={80}
        value={condition.text}
        error={problem}
        onChange={(event) => onChange({ ...condition, text: event.target.value })}
        fieldClassName={VALUE_CLASS}
      />
    );
  }
  if (condition.kind === "emailDomain") {
    return (
      <TextInput
        id={id}
        aria-label={label}
        placeholder={t("editor.domainPlaceholder")}
        maxLength={120}
        value={condition.domain}
        error={problem}
        onChange={(event) => onChange({ ...condition, domain: event.target.value })}
        fieldClassName={VALUE_CLASS}
      />
    );
  }
  return (
    <Select<"open" | "closed">
      id={id}
      aria-label={label}
      options={businessHoursOptions(t)}
      value={condition.open ? "open" : "closed"}
      onChange={(value) => onChange({ ...condition, open: value === "open" })}
      fieldClassName={VALUE_CLASS}
    />
  );
}
