import type { BusinessHours, TimeRange } from "../../../shared/types";

/** Lumen Plugins' business hours: weekdays in London, closed on the UK's winter bank holidays. */

function officeHours(): TimeRange[] {
  return [{ start: "09:00", end: "17:30" }];
}

export const businessHours: BusinessHours = {
  timezone: "Europe/London",
  days: {
    monday: officeHours(),
    tuesday: officeHours(),
    wednesday: officeHours(),
    thursday: officeHours(),
    friday: [
      { start: "09:00", end: "12:30" },
      { start: "13:30", end: "16:00" },
    ],
    saturday: [],
    sunday: [],
  },
  holidays: [
    { date: "2026-12-25", name: "Christmas Day" },
    { date: "2026-12-28", name: "Boxing Day (substitute)" },
    { date: "2027-01-01", name: "New Year's Day" },
  ],
  awayReply: {
    enabled: true,
    body: "Thanks for writing in. Our team is offline right now: we answer Monday to Friday, 9am to 5:30pm UK time. We'll reply as soon as we're back.",
  },
};
