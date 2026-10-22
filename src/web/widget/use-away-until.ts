import { nextOpening } from "../../shared/business-hours";
import { useBusinessHours } from "../api/automation-queries";
import { useNow } from "../lib/use-now";

const MINUTE_MS = 60_000;

/**
 * When the team opens again, while it is outside business hours; null while it
 * is open. Rechecked every minute. Null too when business hours can't load, so
 * the widget never claims the team is away when we don't know.
 */
export function useAwayUntil(): Date | null {
  const businessHours = useBusinessHours();
  const now = useNow(MINUTE_MS);
  if (!businessHours.data) {
    return null;
  }
  return nextOpening(businessHours.data, new Date(now));
}
