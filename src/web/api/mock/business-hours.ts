import type { BusinessHours, TimeRange } from "../../../shared/types";
import { dayRangeProblems, minutesOfDay, WEEKDAYS } from "../../../shared/business-hours";
import { ApiError } from "../client";
import { automationStore } from "./automations-store";

/** Saving business hours, checked the way the Worker will check them. */

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function earliestFirst(a: TimeRange, b: TimeRange): number {
  return minutesOfDay(a.start) - minutesOfDay(b.start);
}

function checkDay(ranges: TimeRange[]): void {
  for (const range of ranges) {
    if (!TIME_PATTERN.test(range.start) || !TIME_PATTERN.test(range.end)) {
      throw new ApiError("Opening hours need times like 09:00. Check them and try again.", 422);
    }
  }
  if (dayRangeProblems(ranges).some((problem) => problem !== null)) {
    throw new ApiError("Some opening hours end before they start or overlap. Fix them and try again.", 422);
  }
}

function checkHolidays(hours: BusinessHours): void {
  for (const holiday of hours.holidays) {
    if (!DATE_PATTERN.test(holiday.date)) {
      throw new ApiError("Every holiday needs a date.", 422);
    }
  }
}

export function saveBusinessHours(changes: Partial<BusinessHours>): BusinessHours {
  const saved = structuredClone({ ...automationStore.businessHours, ...changes });
  for (const day of WEEKDAYS) {
    saved.days[day].sort(earliestFirst);
    checkDay(saved.days[day]);
  }
  checkHolidays(saved);
  saved.holidays.sort((a, b) => a.date.localeCompare(b.date));
  if (saved.awayReply.enabled && saved.awayReply.body.trim() === "") {
    throw new ApiError("Write the out-of-hours reply, or turn it off.", 422);
  }
  automationStore.businessHours = saved;
  return saved;
}
