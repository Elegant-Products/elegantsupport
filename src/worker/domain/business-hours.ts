import { dayRangeProblems, minutesOfDay, WEEKDAYS } from "../../shared/business-hours";
import type { BusinessHours, TimeRange, Workspace } from "../../shared/types";
import type { Db } from "../db/client";
import { RequestError } from "../lib/errors";
import { readSettingsDocument, writeSettingsDocument } from "./workspace-settings";

/**
 * When the team answers. The "business hours" condition and the out-of-hours reply
 * read it through isOpenAt (shared/business-hours.ts), the same code the dashboard uses.
 */

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function weekdayHours(): TimeRange[] {
  return [{ start: "09:00", end: "17:00" }];
}

/** A new workspace: weekdays 9 to 5 in its own timezone, no holidays, no out-of-hours reply. */
function defaultBusinessHours(workspace: Workspace): BusinessHours {
  return {
    timezone: workspace.timezone,
    days: {
      monday: weekdayHours(),
      tuesday: weekdayHours(),
      wednesday: weekdayHours(),
      thursday: weekdayHours(),
      friday: weekdayHours(),
      saturday: [],
      sunday: [],
    },
    holidays: [],
    awayReply: { enabled: false, answersEmail: true, body: "" },
  };
}

export async function getBusinessHours(db: Db, workspace: Workspace): Promise<BusinessHours> {
  const saved = await readSettingsDocument<BusinessHours>(db, workspace.id, "businessHours");
  return saved ?? defaultBusinessHours(workspace);
}

function invalid(message: string): never {
  throw new RequestError(422, message);
}

function earliestFirst(a: TimeRange, b: TimeRange): number {
  return minutesOfDay(a.start) - minutesOfDay(b.start);
}

function checkDay(ranges: TimeRange[]): void {
  for (const range of ranges) {
    if (!TIME_PATTERN.test(range.start) || !TIME_PATTERN.test(range.end)) {
      invalid("Opening hours need times like 09:00. Check them and try again.");
    }
  }
  if (dayRangeProblems(ranges).some((problem) => problem !== null)) {
    invalid("Some opening hours end before they start or overlap. Fix them and try again.");
  }
}

function isKnownTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

/** The fields to change. `days` names only the weekdays to change. */
export type BusinessHoursChanges = Partial<Omit<BusinessHours, "days">> & { days?: Partial<BusinessHours["days"]> };

/** Saves the fields given; the rest stay as saved now. Each day's hours earliest first, holidays by date. Refuses what the mock refuses, and a timezone that doesn't exist. */
export async function saveBusinessHours(db: Db, workspace: Workspace, changes: BusinessHoursChanges, now: Date): Promise<BusinessHours> {
  const current = await getBusinessHours(db, workspace);
  const saved: BusinessHours = structuredClone({ ...current, ...changes, days: { ...current.days, ...changes.days } });
  if (!isKnownTimezone(saved.timezone)) {
    invalid("Pick a timezone from the list.");
  }
  for (const day of WEEKDAYS) {
    saved.days[day].sort(earliestFirst);
    checkDay(saved.days[day]);
  }
  for (const holiday of saved.holidays) {
    if (!DATE_PATTERN.test(holiday.date)) {
      invalid("Every holiday needs a date.");
    }
  }
  saved.holidays.sort((a, b) => a.date.localeCompare(b.date));
  if (saved.awayReply.enabled && saved.awayReply.body.trim() === "") {
    invalid("Write the out-of-hours reply, or turn it off.");
  }
  await writeSettingsDocument(db, workspace.id, "businessHours", saved, now);
  return saved;
}
