import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Moon } from "lucide-react";

const DAY_MS = 24 * 60 * 60_000;

/** "9:00 AM" or "09:00", in the customer's own time and language. */
function timeOfDay(moment: Date): string {
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(moment);
}

function isSameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}

/** "Monday" within the coming week; a date like "2 January" when it's further off. */
function dayName(moment: Date, now: Date): string {
  const withinAWeek = moment.getTime() - now.getTime() < 6 * DAY_MS;
  if (withinAWeek) {
    return new Intl.DateTimeFormat(undefined, { weekday: "long" }).format(moment);
  }
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "long" }).format(moment);
}

function awayText(opensAt: Date, t: TFunction): string {
  const now = new Date();
  const time = timeOfDay(opensAt);
  if (isSameDay(opensAt, now)) {
    return t("away.today", { time });
  }
  return t("away.later", { day: dayName(opensAt, now), time });
}

/** Under the widget's welcome while the team is outside business hours: "We're away. We reply from Monday at 9:00 AM." */
export function AwayNotice({ opensAt }: { opensAt: Date }) {
  const { t } = useTranslation("widget");
  return (
    <p className="mt-1 inline-flex items-center gap-1.5 text-[13px] opacity-90">
      <Moon className="size-3.5 shrink-0" aria-hidden="true" />
      {awayText(opensAt, t)}
    </p>
  );
}
