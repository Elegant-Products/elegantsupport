import type { TFunction } from "i18next";
import type { SelectOption } from "../../components/select";

/** The time zones offered wherever a timezone is picked: the workspace and its business hours. */
const TIMEZONES = [
  "UTC",
  "America/Los_Angeles",
  "America/Denver",
  "America/Chicago",
  "America/New_York",
  "America/Sao_Paulo",
  "Europe/London",
  "Europe/Berlin",
  "Africa/Cairo",
  "Asia/Dubai",
  "Asia/Karachi",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
  "Pacific/Auckland",
];

/** The listed time zones by city name, plus the current one when it isn't listed, so it still shows. */
export function timezoneOptions(t: TFunction, current: string): SelectOption[] {
  const options: SelectOption[] = TIMEZONES.map((zone) => ({ value: zone, label: t(`settings:workspace.timezones.${zone}`) }));
  if (!TIMEZONES.includes(current)) {
    options.push({ value: current, label: current });
  }
  return options;
}
