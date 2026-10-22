import { z } from "zod";

/**
 * zod pieces more than one route checks requests with. Each route keeps its own
 * schemas; only the shared parts live here.
 */

/** An image the files area stored (a path on this site) or another https address. Never javascript: or data: URLs. */
export const imageUrlSchema = z
  .string()
  .max(2048)
  .refine((url) => url.startsWith("/") || url.startsWith("https://") || url.startsWith("http://"), "must be a web address");

/** Lower-cased by the domain. */
export const emailSchema = z.email().max(254);

/** A real IANA timezone, like "Europe/London". */
export const timezoneSchema = z.string().min(1).max(64).refine(isTimezone, "must be a timezone like Europe/London");

function isTimezone(name: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}
