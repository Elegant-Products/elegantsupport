/**
 * The snooze presets and when each ends, worked out from the agent's own clock.
 * - Later today: three hours from now, on the hour. Not offered once that
 *   would fall tomorrow.
 * - Tomorrow morning: 9:00 tomorrow.
 * - Next week: 9:00 next Monday.
 */

export type SnoozePreset = "laterToday" | "tomorrowMorning" | "nextWeek";

const MORNING_HOUR = 9;
const LATER_TODAY_HOURS = 3;
const MONDAY = 1;
const DAYS_IN_WEEK = 7;

function atMorning(day: Date): Date {
  const morning = new Date(day);
  morning.setHours(MORNING_HOUR, 0, 0, 0);
  return morning;
}

function laterToday(now: Date): Date | null {
  const later = new Date(now);
  later.setHours(later.getHours() + LATER_TODAY_HOURS + 1, 0, 0, 0);
  if (later.getDate() !== now.getDate()) {
    return null;
  }
  return later;
}

function tomorrowMorning(now: Date): Date {
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return atMorning(tomorrow);
}

function nextMondayMorning(now: Date): Date {
  let daysAhead = (MONDAY - now.getDay() + DAYS_IN_WEEK) % DAYS_IN_WEEK;
  if (daysAhead === 0) {
    daysAhead = DAYS_IN_WEEK;
  }
  const monday = new Date(now);
  monday.setDate(monday.getDate() + daysAhead);
  return atMorning(monday);
}

/** Each preset on offer right now, with when it ends. */
export function snoozePresets(now: Date): Array<{ preset: SnoozePreset; until: Date }> {
  const presets: Array<{ preset: SnoozePreset; until: Date }> = [];
  const later = laterToday(now);
  if (later) {
    presets.push({ preset: "laterToday", until: later });
  }
  presets.push({ preset: "tomorrowMorning", until: tomorrowMorning(now) });
  presets.push({ preset: "nextWeek", until: nextMondayMorning(now) });
  return presets;
}

function twoDigits(value: number): string {
  return String(value).padStart(2, "0");
}

/** The local "YYYY-MM-DDTHH:MM" a datetime-local field holds. */
export function toDateTimeLocal(date: Date): string {
  const day = `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
  return `${day}T${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`;
}
