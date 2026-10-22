import { useTranslation } from "react-i18next";
import { Plus, X } from "lucide-react";
import type { BusinessHours, TimeRange, Weekday } from "../../../../shared/types";
import { dayRangeProblems, WEEKDAYS } from "../../../../shared/business-hours";
import { Button, IconButton } from "../../../components/button";
import { FieldMessage, TextInput } from "../../../components/fields";

/** The hours a day gets when its first range is added. */
const NEW_RANGE: TimeRange = { start: "09:00", end: "17:00" };

/** The id of a range's closing-time field, so a failed save can focus the first bad one. */
export function rangeFieldId(day: Weekday, index: number): string {
  return `business-hours-${day}-${index}-end`;
}

/** The first range with a problem, in the order the days show, or null when every day is fine. */
export function firstRangeProblemId(days: BusinessHours["days"]): string | null {
  for (const day of WEEKDAYS) {
    const problems = dayRangeProblems(days[day]);
    const index = problems.findIndex((problem) => problem !== null);
    if (index !== -1) {
      return rangeFieldId(day, index);
    }
  }
  return null;
}

interface WeekdayHoursProps {
  days: BusinessHours["days"];
  onChange: (days: BusinessHours["days"]) => void;
}

/** Monday to Sunday, each with any number of opening ranges. A day with none is closed. */
export function WeekdayHours({ days, onChange }: WeekdayHoursProps) {
  const { t } = useTranslation("automations");

  function changeDay(day: Weekday, ranges: TimeRange[]) {
    onChange({ ...days, [day]: ranges });
  }

  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-[13px] font-medium text-ink">{t("hours.weekly")}</legend>
      <ul className="flex flex-col divide-y divide-line rounded-control border border-line">
        {WEEKDAYS.map((day) => (
          <DayRow key={day} day={day} ranges={days[day]} onChange={(ranges) => changeDay(day, ranges)} />
        ))}
      </ul>
    </fieldset>
  );
}

function DayRow({ day, ranges, onChange }: { day: Weekday; ranges: TimeRange[]; onChange: (ranges: TimeRange[]) => void }) {
  const { t } = useTranslation("automations");
  const dayName = t(`hours.days.${day}`);
  const problems = dayRangeProblems(ranges);

  function changeRange(index: number, range: TimeRange) {
    const next = [...ranges];
    next[index] = range;
    onChange(next);
  }

  function removeRange(index: number) {
    onChange(ranges.filter((_, position) => position !== index));
  }

  function addRange() {
    onChange([...ranges, NEW_RANGE]);
  }

  return (
    <li className="flex gap-4 px-3 py-2.5 @max-lg:flex-col @max-lg:gap-2">
      <span className="w-28 shrink-0 pt-2.5 text-[13px] font-medium text-ink @max-lg:pt-0">{dayName}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {ranges.length === 0 ? <ClosedDay dayName={dayName} onAdd={addRange} /> : null}
        {ranges.map((range, index) => (
          <RangeRow
            key={index}
            day={day}
            index={index}
            range={range}
            problem={problems[index]}
            onChange={(next) => changeRange(index, next)}
            onRemove={() => removeRange(index)}
            onAdd={index === ranges.length - 1 ? addRange : null}
          />
        ))}
        {ranges.length > 0 ? <NarrowAddButton dayName={dayName} onAdd={addRange} /> : null}
      </div>
    </li>
  );
}

/** On narrow screens a range row has no room for its + button, so the day gets this one under its ranges instead. */
function NarrowAddButton({ dayName, onAdd }: { dayName: string; onAdd: () => void }) {
  const { t } = useTranslation("automations");
  return (
    <div className="hidden @max-md:block">
      <Button
        size="small"
        variant="ghost"
        icon={<Plus className="size-4" aria-hidden="true" />}
        onClick={onAdd}
        aria-label={t("hours.addHoursTo", { day: dayName })}
      >
        {t("hours.addHours")}
      </Button>
    </div>
  );
}

function ClosedDay({ dayName, onAdd }: { dayName: string; onAdd: () => void }) {
  const { t } = useTranslation("automations");
  return (
    <div className="flex items-center gap-3">
      <span className="text-[13px] text-muted">{t("hours.closed")}</span>
      <Button
        size="small"
        variant="ghost"
        icon={<Plus className="size-4" aria-hidden="true" />}
        onClick={onAdd}
        aria-label={t("hours.addHoursTo", { day: dayName })}
      >
        {t("hours.addHours")}
      </Button>
    </div>
  );
}

interface RangeRowProps {
  day: Weekday;
  index: number;
  range: TimeRange;
  problem: "endBeforeStart" | "overlaps" | null;
  onChange: (range: TimeRange) => void;
  onRemove: () => void;
  /** Adds another range to the day; only the day's last range offers it. */
  onAdd: (() => void) | null;
}

function RangeRow({ day, index, range, problem, onChange, onRemove, onAdd }: RangeRowProps) {
  const { t } = useTranslation("automations");
  const dayName = t(`hours.days.${day}`);
  const endId = rangeFieldId(day, index);
  const problemText = problem ? t(`hours.problems.${problem}`) : null;
  const describedBy = problemText ? `${endId}-error` : undefined;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2 @max-md:gap-1.5">
        <TextInput
          type="time"
          aria-label={t("hours.opens", { day: dayName })}
          value={range.start}
          onChange={(event) => onChange({ ...range, start: event.target.value })}
          invalid={problem !== null}
          aria-describedby={describedBy}
          fieldClassName="w-32 @max-md:w-auto @max-md:min-w-0 @max-md:flex-1"
        />
        <span className="text-[13px] text-muted">{t("hours.to")}</span>
        <TextInput
          id={endId}
          type="time"
          aria-label={t("hours.closes", { day: dayName })}
          value={range.end}
          onChange={(event) => onChange({ ...range, end: event.target.value })}
          invalid={problem !== null}
          aria-describedby={describedBy}
          fieldClassName="w-32 @max-md:w-auto @max-md:min-w-0 @max-md:flex-1"
        />
        <IconButton label={t("hours.removeHours", { day: dayName, start: range.start, end: range.end })} onClick={onRemove}>
          <X className="size-4" aria-hidden="true" />
        </IconButton>
        {onAdd ? (
          <IconButton label={t("hours.addHoursTo", { day: dayName })} onClick={onAdd} className="@max-md:hidden">
            <Plus className="size-4" aria-hidden="true" />
          </IconButton>
        ) : null}
      </div>
      <FieldMessage id={endId} error={problemText} />
    </div>
  );
}
