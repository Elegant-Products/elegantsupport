import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { AutomationAction, AutomationCondition, AutomationRule, AutomationTrigger } from "../../../../shared/types";
import { useSaveAutomationRule } from "../../../api/automation-queries";
import { TextInput } from "../../../components/fields";
import { FormModalFooter, Modal } from "../../../components/modal";
import { Select } from "../../../components/select";
import { InlineMessage } from "../../../components/states";
import { useToast } from "../../../components/toast";
import { focusField, splitSaveError } from "../../../lib/validation";
import { ActionRow, actionFieldId } from "./rule-action-row";
import { actionProblem, blankAction, blankCondition, conditionProblem, triggerOptions } from "./rule-choices";
import { ConditionRow, conditionFieldId } from "./rule-condition-row";
import type { RuleLookups } from "./rule-lookups";
import { AddLineButton, SentenceLine, useLineWord } from "./rule-row-parts";

const FORM_ID = "automation-rule-form";
const NAME_ID = "automation-rule-name";
const NAME_MAX_LENGTH = 60;
/** The API answers a name that's taken with 409, which belongs under the Name field. */
const NAME_TAKEN_STATUS = 409;

interface RuleDraft {
  name: string;
  trigger: AutomationTrigger;
  conditions: AutomationCondition[];
  actions: AutomationAction[];
}

function draftFrom(rule: AutomationRule | null): RuleDraft {
  if (!rule) {
    return { name: "", trigger: "conversation_created", conditions: [], actions: [blankAction("assign")] };
  }
  return { name: rule.name, trigger: rule.trigger, conditions: rule.conditions, actions: rule.actions };
}

function replaceAt<Item>(items: Item[], index: number, item: Item): Item[] {
  const next = [...items];
  next[index] = item;
  return next;
}

function removeAt<Item>(items: Item[], index: number): Item[] {
  return items.filter((_, position) => position !== index);
}

/** Creates a rule, or edits one when `rule` is given: "When <trigger>, if <conditions>, then <actions>". */
export function RuleModal({ rule, lookups, onClose }: { rule: AutomationRule | null; lookups: RuleLookups; onClose: () => void }) {
  const { t } = useTranslation("automations");
  const { showToast } = useToast();
  const saveRule = useSaveAutomationRule();
  const [draft, setDraft] = useState<RuleDraft>(() => draftFrom(rule));
  // Problems show once Save is pressed (or the name field is left empty), then follow every change.
  const [submitted, setSubmitted] = useState(false);
  const [nameTouched, setNameTouched] = useState(false);
  const conditionWord = useLineWord(t("editor.if"));
  const actionWord = useLineWord(t("editor.then"));

  function change<Key extends keyof RuleDraft>(key: Key, value: RuleDraft[Key]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function nameProblem(): string | null {
    if (draft.name.trim() === "") {
      return t("editor.nameRequired");
    }
    return null;
  }

  const conditionProblems = draft.conditions.map((condition) => conditionProblem(condition, lookups, t));
  const actionProblems = draft.actions.map((action) => actionProblem(action, lookups, t));

  /** The first field to fix, top to bottom. */
  function firstProblemId(): string | null {
    if (nameProblem()) {
      return NAME_ID;
    }
    const conditionIndex = conditionProblems.findIndex((problem) => problem !== null);
    if (conditionIndex !== -1) {
      return conditionFieldId(conditionIndex);
    }
    const actionIndex = actionProblems.findIndex((problem) => problem !== null);
    if (actionIndex !== -1) {
      return actionFieldId(actionIndex);
    }
    return null;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    const problemId = firstProblemId();
    if (problemId) {
      focusField(problemId);
      return;
    }
    const isEditing = rule !== null;
    const input = { ...draft, id: rule?.id, name: draft.name.trim(), enabled: rule?.enabled ?? true };
    saveRule.mutate(input, {
      onSuccess: () => {
        showToast(isEditing ? t("editor.updated") : t("editor.created"));
        onClose();
      },
    });
  }

  const { fieldError, formError } = splitSaveError(saveRule.error, NAME_TAKEN_STATUS, t("common:states.saveFailed"));

  /** An empty name once the field was left or Save pressed; otherwise the API's "name taken". */
  function nameError(): string | null {
    const emptyName = submitted || nameTouched ? nameProblem() : null;
    if (emptyName) {
      return emptyName;
    }
    return fieldError;
  }

  const hasUnsavedInput = JSON.stringify(draft) !== JSON.stringify(draftFrom(rule));
  const title = rule ? t("editor.editTitle") : t("editor.newTitle");
  const submitLabel = rule ? t("common:actions.save") : t("editor.create");

  return (
    <Modal
      open
      onClose={onClose}
      hasUnsavedInput={hasUnsavedInput}
      title={title}
      description={t("editor.description")}
      width="wide"
      footer={<FormModalFooter formId={FORM_ID} submitLabel={submitLabel} loading={saveRule.isPending} onCancel={onClose} />}
    >
      <form id={FORM_ID} noValidate onSubmit={submit} className="flex flex-col gap-5">
        <TextInput
          id={NAME_ID}
          label={t("editor.name")}
          placeholder={t("editor.namePlaceholder")}
          required
          maxLength={NAME_MAX_LENGTH}
          value={draft.name}
          error={nameError()}
          onChange={(event) => change("name", event.target.value)}
          onBlur={() => setNameTouched(true)}
        />

        <div className="flex flex-col gap-3">
          <SentenceLine word={t("editor.when")}>
            <Select
              aria-label={t("editor.trigger")}
              options={triggerOptions(t)}
              value={draft.trigger}
              onChange={(trigger) => change("trigger", trigger)}
              fieldClassName="min-w-0 flex-1"
            />
          </SentenceLine>

          {draft.conditions.length === 0 ? (
            <SentenceLine word={t("editor.if")}>
              <p className="pt-2.5 text-[13px] text-muted">{t("editor.noConditions")}</p>
            </SentenceLine>
          ) : null}
          {draft.conditions.map((condition, index) => (
            <ConditionRow
              key={index}
              index={index}
              word={conditionWord(index)}
              condition={condition}
              lookups={lookups}
              problem={submitted ? conditionProblems[index] : null}
              onChange={(next) => change("conditions", replaceAt(draft.conditions, index, next))}
              onRemove={() => change("conditions", removeAt(draft.conditions, index))}
            />
          ))}
          <AddLineButton label={t("editor.addCondition")} onClick={() => change("conditions", [...draft.conditions, blankCondition("mailbox")])} />

          {draft.actions.map((action, index) => (
            <ActionRow
              key={index}
              index={index}
              word={actionWord(index)}
              action={action}
              lookups={lookups}
              problem={submitted ? actionProblems[index] : null}
              onChange={(next) => change("actions", replaceAt(draft.actions, index, next))}
              onRemove={draft.actions.length > 1 ? () => change("actions", removeAt(draft.actions, index)) : null}
            />
          ))}
          <AddLineButton label={t("editor.addAction")} onClick={() => change("actions", [...draft.actions, blankAction("addTag")])} />
        </div>

        {formError ? <InlineMessage tone="error">{formError}</InlineMessage> : null}
      </form>
    </Modal>
  );
}
