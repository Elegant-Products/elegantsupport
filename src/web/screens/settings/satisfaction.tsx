import { useState, type FormEvent } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import type { SatisfactionSettings } from "../../../shared/types";
import { SATISFACTION_DELAY_HOURS } from "../../../shared/satisfaction";
import { useSaveSatisfactionSettings, useSatisfactionSettings } from "../../api/queries";
import { Button } from "../../components/button";
import { TextInput } from "../../components/fields";
import { LoadingCard, Panel } from "../../components/layout";
import { useLeaveGuard, valuesDiffer } from "../../components/leave-guard";
import { SectionPage } from "../../components/section-layout";
import { Select, type SelectOption } from "../../components/select";
import { SectionError } from "../../components/states";
import { useToast } from "../../components/toast";
import { Switch } from "../../components/toggles";
import { errorMessage } from "../../lib/validation";
import { FormFooter } from "./settings-parts";
import { SatisfactionEmailPreview } from "./satisfaction-email-preview";

const MAX_QUESTION_LENGTH = 120;

/**
 * Settings → Satisfaction ratings: whether customers are asked, the question,
 * a comment box, and when the email goes out after a ticket closes, with a
 * preview of the email beside the form.
 */
export function SatisfactionSettingsPage() {
  const { t } = useTranslation("satisfaction");
  const satisfaction = useSatisfactionSettings();

  return (
    <SectionPage title={t("nav")} description={t("settings.description")}>
      {satisfaction.isPending ? <LoadingCard rows={4} /> : null}
      {satisfaction.isError ? <SectionError what={t("nav")} onRetry={() => void satisfaction.refetch()} retrying={satisfaction.isFetching} /> : null}
      {satisfaction.data ? <SatisfactionForm saved={satisfaction.data} /> : null}
    </SectionPage>
  );
}

/** "As soon as the ticket is closed", "4 hours after…", "1 day after…". */
function delayLabel(hours: number, t: TFunction): string {
  if (hours === 0) {
    return t("settings.delays.now");
  }
  if (hours < 24) {
    return t("settings.delays.hours", { count: hours });
  }
  return t("settings.delays.days", { count: hours / 24 });
}

function delayOptions(t: TFunction): SelectOption[] {
  const options: SelectOption[] = [];
  for (const hours of SATISFACTION_DELAY_HOURS) {
    options.push({ value: String(hours), label: delayLabel(hours, t) });
  }
  return options;
}

function SatisfactionForm({ saved }: { saved: SatisfactionSettings }) {
  const { t } = useTranslation("satisfaction");
  const { showToast } = useToast();
  const saveSettings = useSaveSatisfactionSettings();
  const [settings, setSettings] = useState<SatisfactionSettings>(saved);
  const [questionError, setQuestionError] = useState<string | null>(null);
  const isDirty = valuesDiffer(settings, saved);
  const { leaveDialog } = useLeaveGuard(isDirty);

  function change<Key extends keyof SatisfactionSettings>(key: Key, value: SatisfactionSettings[Key]) {
    setSettings((current) => ({ ...current, [key]: value }));
  }

  function changeQuestion(question: string) {
    change("question", question);
    setQuestionError(null);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (settings.enabled && settings.question.trim() === "") {
      setQuestionError(t("settings.questionRequired"));
      return;
    }
    saveSettings.mutate(settings, { onSuccess: () => showToast(t("settings.saved")) });
  }

  const saveError = errorMessage(saveSettings.error, t("common:states.saveFailed"));

  return (
    <div className="grid grid-cols-1 items-start gap-6 @3xl:grid-cols-[minmax(0,1fr)_380px]">
      <form noValidate onSubmit={submit} className="flex min-w-0 flex-col gap-6">
        <Panel title={t("settings.panelTitle")} description={t("settings.panelDescription")}>
          <Switch
            checked={settings.enabled}
            onChange={(value) => change("enabled", value)}
            label={t("settings.enabled")}
            description={t("settings.enabledHint")}
          />
          {settings.enabled ? (
            <>
              <TextInput
                label={t("settings.question")}
                hint={t("settings.questionHint")}
                required
                maxLength={MAX_QUESTION_LENGTH}
                value={settings.question}
                error={questionError}
                onChange={(event) => changeQuestion(event.target.value)}
              />
              <Switch
                checked={settings.askForComment}
                onChange={(value) => change("askForComment", value)}
                label={t("settings.comment")}
                description={t("settings.commentHint")}
              />
              <Select
                label={t("settings.when")}
                hint={t("settings.whenHint")}
                options={delayOptions(t)}
                value={String(settings.delayHours)}
                onChange={(value) => change("delayHours", Number(value))}
                fieldClassName="max-w-sm"
              />
            </>
          ) : null}
        </Panel>

        <FormFooter error={saveError} unsaved={isDirty}>
          <Button type="submit" variant="primary" loading={saveSettings.isPending}>
            {t("common:actions.save")}
          </Button>
        </FormFooter>
        {leaveDialog}
      </form>

      <SatisfactionEmailPreview settings={settings} />
    </div>
  );
}
