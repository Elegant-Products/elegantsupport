import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { AutoCloseSettings } from "../../../../shared/types";
import { useAutoClose, useSaveAutoClose } from "../../../api/automation-queries";
import { Button } from "../../../components/button";
import { TextInput } from "../../../components/fields";
import { LoadingCard, Panel } from "../../../components/layout";
import { useLeaveGuard } from "../../../components/leave-guard";
import { SectionError } from "../../../components/states";
import { useToast } from "../../../components/toast";
import { Switch } from "../../../components/toggles";
import { errorMessage, focusField } from "../../../lib/validation";
import { FormFooter } from "../settings-parts";

const DAYS_ID = "auto-close-days";
const MAX_DAYS = 365;

/** The Auto-close part of Settings → Automations. It loads, fails and saves on its own. */
export function AutoCloseSection() {
  const { t } = useTranslation("automations");
  const autoClose = useAutoClose();

  if (autoClose.isPending) {
    return <LoadingCard rows={2} />;
  }
  if (autoClose.isError) {
    return <SectionError what={t("autoClose.title")} onRetry={() => void autoClose.refetch()} retrying={autoClose.isFetching} />;
  }
  return <AutoCloseForm saved={autoClose.data} />;
}

/** The days as a whole number from 1 to 365, or null when the field holds anything else. */
function parseDays(text: string): number | null {
  const days = Number(text);
  if (text.trim() === "" || !Number.isInteger(days) || days < 1 || days > MAX_DAYS) {
    return null;
  }
  return days;
}

function AutoCloseForm({ saved }: { saved: AutoCloseSettings }) {
  const { t } = useTranslation("automations");
  const { showToast } = useToast();
  const saveAutoClose = useSaveAutoClose();
  const [enabled, setEnabled] = useState(saved.enabled);
  // Kept as typed, so a half-written number can be corrected without jumping.
  const [daysText, setDaysText] = useState(String(saved.days));
  const [daysError, setDaysError] = useState<string | null>(null);
  const isDirty = enabled !== saved.enabled || daysText !== String(saved.days);
  const { leaveDialog } = useLeaveGuard(isDirty);

  function checkDays(): number | null {
    const days = parseDays(daysText);
    setDaysError(days === null ? t("autoClose.daysInvalid", { max: MAX_DAYS }) : null);
    return days;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const days = checkDays();
    if (days === null) {
      focusField(DAYS_ID);
      return;
    }
    saveAutoClose.mutate({ enabled, days }, { onSuccess: () => showToast(t("autoClose.saved")) });
  }

  const shownDays = parseDays(daysText) ?? saved.days;
  const saveError = errorMessage(saveAutoClose.error, t("common:states.saveFailed"));

  return (
    <form noValidate onSubmit={submit}>
      <Panel title={t("autoClose.title")} description={t("autoClose.description")}>
        <Switch checked={enabled} onChange={setEnabled} label={t("autoClose.enabled")} description={t("autoClose.enabledHint", { count: shownDays })} />
        {enabled ? (
          <TextInput
            id={DAYS_ID}
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_DAYS}
            label={t("autoClose.days")}
            hint={t("autoClose.daysHint")}
            required
            value={daysText}
            error={daysError}
            onChange={(event) => {
              setDaysText(event.target.value);
              setDaysError(null);
            }}
            onBlur={checkDays}
            fieldClassName="max-w-xs"
          />
        ) : null}
        <FormFooter error={saveError} unsaved={isDirty}>
          <Button type="submit" variant="primary" loading={saveAutoClose.isPending}>
            {t("common:actions.save")}
          </Button>
        </FormFooter>
      </Panel>
      {leaveDialog}
    </form>
  );
}
