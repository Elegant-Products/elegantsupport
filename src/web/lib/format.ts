import type { TFunction } from "i18next";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "just now", "14 min ago", "3 hr ago", "yesterday", then a date. */
export function relativeTime(iso: string | null, t: TFunction): string {
  if (!iso) {
    return t("common:time.never");
  }
  const elapsed = Date.now() - new Date(iso).getTime();
  if (elapsed < MINUTE) {
    return t("common:time.justNow");
  }
  if (elapsed < HOUR) {
    return t("common:time.minutesAgo", { count: Math.floor(elapsed / MINUTE) });
  }
  if (elapsed < DAY) {
    return t("common:time.hoursAgo", { count: Math.floor(elapsed / HOUR) });
  }
  if (elapsed < 7 * DAY) {
    return t("common:time.daysAgo", { count: Math.floor(elapsed / DAY) });
  }
  return formatDate(iso);
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
}

export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

/** A length of time in whole minutes: "12 min", "2 hr", "1 hr 20 min". */
export function formatDuration(minutes: number, t: TFunction): string {
  if (minutes < 60) {
    return t("common:duration.minutes", { count: minutes });
  }
  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  if (restMinutes === 0) {
    return t("common:duration.hours", { count: hours });
  }
  return t("common:duration.hoursAndMinutes", { hours, minutes: restMinutes });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatMoney(amount: number): string {
  return new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(amount);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat().format(value);
}

/** "Sara Malik" → "Sara". */
export function firstName(fullName: string): string {
  return fullName.split(" ")[0];
}

/** "Sara Malik" → "SM". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}
