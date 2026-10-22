import type { BusinessHours, TimeRange, Weekday } from "./types";

/**
 * Whether a team is open at a moment, and when it opens next. The web app
 * (the widget's "We're away" line, the settings page) and the Worker (the
 * "business hours" condition, the out-of-hours reply) share these, so they
 * always agree.
 */

/** Monday first. */
export const WEEKDAYS: Weekday[] = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** Holidays and weekdays repeat, so a year ahead always finds the next opening if there is one. */
const DAYS_TO_SEARCH = 366;

/** "09:30" → 570. */
export function minutesOfDay(time: string): number {
  const [hours, minutes] = time.split(":");
  return Number(hours) * 60 + Number(minutes);
}

export type TimeRangeProblem = "endBeforeStart" | "overlaps";

function overlap(a: TimeRange, b: TimeRange): boolean {
  return minutesOfDay(a.start) < minutesOfDay(b.end) && minutesOfDay(b.start) < minutesOfDay(a.end);
}

/**
 * What is wrong with each of a day's ranges, in the order given: a range that
 * ends before it starts, or one that overlaps a range listed before it. Null
 * for a range that's fine.
 */
export function dayRangeProblems(ranges: TimeRange[]): Array<TimeRangeProblem | null> {
  const problems: Array<TimeRangeProblem | null> = [];
  for (let index = 0; index < ranges.length; index += 1) {
    const range = ranges[index];
    let problem: TimeRangeProblem | null = null;
    if (minutesOfDay(range.end) <= minutesOfDay(range.start)) {
      problem = "endBeforeStart";
    } else if (ranges.slice(0, index).some((earlier) => overlap(range, earlier))) {
      problem = "overlaps";
    }
    problems.push(problem);
  }
  return problems;
}

/** A moment as a wall clock in a timezone. */
interface WallClock {
  year: number;
  /** 1 to 12. */
  month: number;
  day: number;
  /** Minutes since midnight. */
  minutes: number;
}

function wallClockAt(instant: Date, timezone: string): WallClock {
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  });
  const parts: Record<string, number> = {};
  for (const part of format.formatToParts(instant)) {
    parts[part.type] = Number(part.value);
  }
  return { year: parts.year, month: parts.month, day: parts.day, minutes: parts.hour * 60 + parts.minute };
}

/** The wall clock as if it were UTC, in milliseconds. Comparing it with the real moment gives the timezone's offset. */
function wallClockAsUtc(clock: WallClock): number {
  return Date.UTC(clock.year, clock.month - 1, clock.day) + clock.minutes * MINUTE_MS;
}

/** How far the timezone is ahead of UTC at a moment (milliseconds since 1970), in milliseconds. The cloud's reports count days with it. */
export function offsetAt(instant: number, timezone: string): number {
  const wholeMinute = Math.floor(instant / MINUTE_MS) * MINUTE_MS;
  return wallClockAsUtc(wallClockAt(new Date(wholeMinute), timezone)) - wholeMinute;
}

/** The moment a wall clock shows a time in a timezone. Checked twice, because the offset can change on that day. */
function instantOf(dayStartUtc: number, minutes: number, timezone: string): Date {
  const asUtc = dayStartUtc + minutes * MINUTE_MS;
  const firstGuess = asUtc - offsetAt(asUtc, timezone);
  const corrected = asUtc - offsetAt(firstGuess, timezone);
  return new Date(corrected);
}

/** "YYYY-MM-DD" for a day given as midnight UTC. */
function dateKey(dayStartUtc: number): string {
  return new Date(dayStartUtc).toISOString().slice(0, 10);
}

/** Date.getUTCDay counts from Sunday. */
function weekdayOf(dayStartUtc: number): Weekday {
  const sundayFirst = new Date(dayStartUtc).getUTCDay();
  return WEEKDAYS[(sundayFirst + 6) % 7];
}

function isHoliday(hours: BusinessHours, dayStartUtc: number): boolean {
  const key = dateKey(dayStartUtc);
  return hours.holidays.some((holiday) => holiday.date === key);
}

/** The opening hours on a day: none on a holiday. */
function rangesOn(hours: BusinessHours, dayStartUtc: number): TimeRange[] {
  if (isHoliday(hours, dayStartUtc)) {
    return [];
  }
  return hours.days[weekdayOf(dayStartUtc)];
}

export function isOpenAt(hours: BusinessHours, instant: Date): boolean {
  const clock = wallClockAt(instant, hours.timezone);
  const today = Date.UTC(clock.year, clock.month - 1, clock.day);
  for (const range of rangesOn(hours, today)) {
    if (minutesOfDay(range.start) <= clock.minutes && clock.minutes < minutesOfDay(range.end)) {
      return true;
    }
  }
  return false;
}

/** When the team next opens after a moment. Null while it is open, and when no day has any hours. */
export function nextOpening(hours: BusinessHours, instant: Date): Date | null {
  if (isOpenAt(hours, instant)) {
    return null;
  }
  const clock = wallClockAt(instant, hours.timezone);
  const today = Date.UTC(clock.year, clock.month - 1, clock.day);
  for (let daysAhead = 0; daysAhead <= DAYS_TO_SEARCH; daysAhead += 1) {
    const day = today + daysAhead * DAY_MS;
    for (const range of rangesOn(hours, day)) {
      const opensLaterToday = minutesOfDay(range.start) > clock.minutes;
      if (daysAhead > 0 || opensLaterToday) {
        return instantOf(day, minutesOfDay(range.start), hours.timezone);
      }
    }
  }
  return null;
}
