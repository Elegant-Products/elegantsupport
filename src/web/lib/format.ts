import i18n, { type TFunction } from "i18next";

// This is the same shared i18next instance the app starts in ../i18n, imported from the
// package so the Worker, which only uses initials() from here, doesn't load the app's strings.

/**
 * Dates, numbers and sizes follow the language the app is shown in, not the
 * browser's own locale, so a screen never mixes the two. Read when a value is
 * formatted, never at module top level, so it follows a language change.
 */
function appLocale(): string {
  return i18n.language;
}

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
  return new Intl.DateTimeFormat(appLocale(), { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
}

export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat(appLocale(), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

/** "Monday 9:00 AM". */
export function formatWeekdayAndTime(moment: Date): string {
  return new Intl.DateTimeFormat(appLocale(), { weekday: "long", hour: "numeric", minute: "2-digit" }).format(moment);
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

/** A file size: "512 B", "48 KB", "2.5 MB". The unit words come from the strings. */
export function formatBytes(bytes: number): string {
  const kilobyte = 1024;
  const megabyte = 1024 * 1024;
  if (bytes < kilobyte) {
    return i18n.t("common:size.bytes", { value: formatNumber(bytes) });
  }
  if (bytes < megabyte) {
    return i18n.t("common:size.kilobytes", { value: formatNumber(Math.round(bytes / kilobyte)) });
  }
  const megabytes = new Intl.NumberFormat(appLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(bytes / megabyte);
  return i18n.t("common:size.megabytes", { value: megabytes });
}

export function formatMoney(amount: number): string {
  return new Intl.NumberFormat(appLocale(), { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(amount);
}

/**
 * An amount a store keeps in the currency's smallest unit (cents), like "$199.00".
 * Without a currency it is the number alone; an unknown currency code shows the code.
 */
export function formatStoreAmount(minorUnits: number, currency: string | null): string {
  const amount = minorUnits / 100;
  const plainAmount = new Intl.NumberFormat(appLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
  if (currency === null) {
    return plainAmount;
  }
  try {
    return new Intl.NumberFormat(appLocale(), { style: "currency", currency }).format(amount);
  } catch {
    return `${plainAmount} ${currency}`;
  }
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat(appLocale()).format(value);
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
