import { useTranslation } from "react-i18next";
import { Plus, X } from "lucide-react";
import type { Holiday } from "../../../../shared/types";
import { Button, IconButton } from "../../../components/button";
import { TextInput } from "../../../components/fields";

export interface HolidayErrors {
  date: string | null;
  name: string | null;
}

export function holidayFieldId(index: number, field: keyof HolidayErrors): string {
  return `business-hours-holiday-${index}-${field}`;
}

interface HolidayListProps {
  holidays: Holiday[];
  /** One entry per holiday, in the same order. */
  errors: HolidayErrors[];
  onChange: (holidays: Holiday[]) => void;
}

/** Days the team is closed whatever the weekday: a date and a name each. */
export function HolidayList({ holidays, errors, onChange }: HolidayListProps) {
  const { t } = useTranslation("automations");

  function changeHoliday(index: number, holiday: Holiday) {
    const next = [...holidays];
    next[index] = holiday;
    onChange(next);
  }

  function removeHoliday(index: number) {
    onChange(holidays.filter((_, position) => position !== index));
  }

  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="text-[13px] font-medium text-ink">{t("hours.holidays.title")}</legend>
      <p className="text-[13px] text-muted">{t("hours.holidays.hint")}</p>
      {holidays.length === 0 ? <p className="text-[13px] text-muted">{t("hours.holidays.empty")}</p> : null}
      {holidays.map((holiday, index) => (
        <div key={index} className="flex items-start gap-2 @max-md:flex-wrap">
          <TextInput
            id={holidayFieldId(index, "date")}
            type="date"
            aria-label={t("hours.holidays.date")}
            value={holiday.date}
            error={errors[index]?.date}
            onChange={(event) => changeHoliday(index, { ...holiday, date: event.target.value })}
            fieldClassName="w-44 @max-md:w-auto @max-md:flex-1"
          />
          <TextInput
            id={holidayFieldId(index, "name")}
            aria-label={t("hours.holidays.name")}
            placeholder={t("hours.holidays.namePlaceholder")}
            maxLength={60}
            value={holiday.name}
            error={errors[index]?.name}
            onChange={(event) => changeHoliday(index, { ...holiday, name: event.target.value })}
            fieldClassName="min-w-0 flex-1 @max-md:order-last @max-md:basis-full"
          />
          <IconButton label={t("hours.holidays.remove", { name: holiday.name || holiday.date })} onClick={() => removeHoliday(index)}>
            <X className="size-4" aria-hidden="true" />
          </IconButton>
        </div>
      ))}
      <div>
        <Button
          size="small"
          variant="ghost"
          icon={<Plus className="size-4" aria-hidden="true" />}
          onClick={() => onChange([...holidays, { date: "", name: "" }])}
        >
          {t("hours.holidays.add")}
        </Button>
      </div>
    </fieldset>
  );
}
