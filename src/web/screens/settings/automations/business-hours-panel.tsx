import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { BusinessHours } from "../../../../shared/types";
import { isOpenAt, nextOpening } from "../../../../shared/business-hours";
import { useBusinessHours, useSaveBusinessHours } from "../../../api/automation-queries";
import { Button } from "../../../components/button";
import { Textarea } from "../../../components/fields";
import { LoadingCard, Panel } from "../../../components/layout";
import { useLeaveGuard, valuesDiffer } from "../../../components/leave-guard";
import { Select } from "../../../components/select";
import { InlineMessage, SectionError } from "../../../components/states";
import { useToast } from "../../../components/toast";
import { Checkbox, Switch } from "../../../components/toggles";
import { formatWeekdayAndTime } from "../../../lib/format";
import { errorMessage, focusField } from "../../../lib/validation";
import { FormFooter } from "../settings-parts";
import { timezoneOptions } from "../timezone-options";
import { firstRangeProblemId, WeekdayHours } from "./weekday-hours";
import { HolidayList, holidayFieldId, type HolidayErrors } from "./holiday-list";

const AWAY_REPLY_ID = "business-hours-away-reply";

/** The Business hours part of Settings → Automations. It loads, fails and saves on its own. */
export function BusinessHoursSection() {
  const { t } = useTranslation("automations");
  const hours = useBusinessHours();

  if (hours.isPending) {
    return <LoadingCard rows={6} />;
  }
  if (hours.isError) {
    return <SectionError what={t("hours.title")} onRetry={() => void hours.refetch()} retrying={hours.isFetching} />;
  }
  return <BusinessHoursForm saved={hours.data} />;
}

interface FormErrors {
  holidays: HolidayErrors[];
  awayReply: string | null;
}

function BusinessHoursForm({ saved }: { saved: BusinessHours }) {
  const { t } = useTranslation("automations");
  const { showToast } = useToast();
  const saveHours = useSaveBusinessHours();
  const [hours, setHours] = useState<BusinessHours>(saved);
  // Missing dates and names show once Save is pressed, not while a new row is still being filled in.
  const [submitted, setSubmitted] = useState(false);
  const isDirty = valuesDiffer(hours, saved);
  const { leaveDialog } = useLeaveGuard(isDirty);

  function change<Key extends keyof BusinessHours>(key: Key, value: BusinessHours[Key]) {
    setHours((current) => ({ ...current, [key]: value }));
  }

  function checkForm(): FormErrors {
    const holidays: HolidayErrors[] = [];
    for (const holiday of hours.holidays) {
      holidays.push({
        date: holiday.date === "" ? t("hours.holidays.dateRequired") : null,
        name: holiday.name.trim() === "" ? t("hours.holidays.nameRequired") : null,
      });
    }
    let awayReply: string | null = null;
    if (hours.awayReply.enabled && hours.awayReply.body.trim() === "") {
      awayReply = t("hours.awayReply.required");
    }
    return { holidays, awayReply };
  }

  /** The first field to fix, top to bottom: a bad range, a holiday, then the reply. */
  function firstProblemId(errors: FormErrors): string | null {
    const rangeId = firstRangeProblemId(hours.days);
    if (rangeId) {
      return rangeId;
    }
    for (let index = 0; index < errors.holidays.length; index += 1) {
      if (errors.holidays[index].date) {
        return holidayFieldId(index, "date");
      }
      if (errors.holidays[index].name) {
        return holidayFieldId(index, "name");
      }
    }
    if (errors.awayReply) {
      return AWAY_REPLY_ID;
    }
    return null;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    const problemId = firstProblemId(checkForm());
    if (problemId) {
      focusField(problemId);
      return;
    }
    saveHours.mutate(hours, {
      onSuccess: (savedHours) => {
        setHours(savedHours);
        showToast(t("hours.saved"));
      },
    });
  }

  const errors = submitted ? checkForm() : { holidays: [], awayReply: null };
  const saveError = errorMessage(saveHours.error, t("common:states.saveFailed"));

  return (
    <form noValidate onSubmit={submit}>
      <Panel title={t("hours.title")} description={t("hours.description")}>
        <OpenNowLine hours={hours} />
        <Select
          label={t("hours.timezone")}
          hint={t("hours.timezoneHint")}
          options={timezoneOptions(t, hours.timezone)}
          value={hours.timezone}
          onChange={(timezone) => change("timezone", timezone)}
          fieldClassName="max-w-xs"
        />
        <WeekdayHours days={hours.days} onChange={(days) => change("days", days)} />
        <HolidayList holidays={hours.holidays} errors={errors.holidays} onChange={(holidays) => change("holidays", holidays)} />
        <Switch
          checked={hours.awayReply.enabled}
          onChange={(enabled) => change("awayReply", { ...hours.awayReply, enabled })}
          label={t("hours.awayReply.label")}
          description={t("hours.awayReply.hint")}
        />
        {hours.awayReply.enabled ? <p className="text-[13px] text-muted">{t("settings:widget.form.automaticEmails")}</p> : null}
        {hours.awayReply.enabled ? (
          <Textarea
            id={AWAY_REPLY_ID}
            label={t("hours.awayReply.body")}
            required
            maxLength={1000}
            rows={4}
            value={hours.awayReply.body}
            error={errors.awayReply}
            onChange={(event) => change("awayReply", { ...hours.awayReply, body: event.target.value })}
          />
        ) : null}
        {hours.awayReply.enabled ? (
          <Checkbox
            checked={hours.awayReply.answersEmail}
            onChange={(answersEmail) => change("awayReply", { ...hours.awayReply, answersEmail })}
            label={t("hours.awayReply.answersEmail")}
            description={t("hours.awayReply.answersEmailHint")}
          />
        ) : null}
        <FormFooter error={saveError} unsaved={isDirty}>
          <Button type="submit" variant="primary" loading={saveHours.isPending}>
            {t("common:actions.save")}
          </Button>
        </FormFooter>
      </Panel>
      {leaveDialog}
    </form>
  );
}

/** Whether the team is open right now by the hours on screen, so a change shows its effect before it's saved. */
function OpenNowLine({ hours }: { hours: BusinessHours }) {
  const { t } = useTranslation("automations");
  const now = new Date();
  if (isOpenAt(hours, now)) {
    return <InlineMessage tone="success">{t("hours.openNow")}</InlineMessage>;
  }
  const opensAt = nextOpening(hours, now);
  if (!opensAt) {
    return <InlineMessage tone="info">{t("hours.neverOpen")}</InlineMessage>;
  }
  return <InlineMessage tone="info">{t("hours.closedNow", { when: formatWeekdayAndTime(opensAt) })}</InlineMessage>;
}
