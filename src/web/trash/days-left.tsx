import { useTranslation } from "react-i18next";
import { daysLeftInTrash } from "../../shared/trash";
import { Badge } from "../components/badges";
import { useNow } from "../lib/use-now";

/** From this many days left, the countdown shows in warning colours. */
const FEW_DAYS_LEFT = 3;
const MINUTE_MS = 60_000;

/** Whole days until a record trashed at `trashedAt` is deleted for good, kept current while the page is open. */
export function useDaysLeft(trashedAt: string): number {
  const now = useNow(MINUTE_MS);
  return daysLeftInTrash(trashedAt, now);
}

/** The "Deleted in" cell: "12 days", or "Today". */
export function DaysLeftBadge({ trashedAt }: { trashedAt: string }) {
  const { t } = useTranslation("trash");
  const days = useDaysLeft(trashedAt);
  const tone = days <= FEW_DAYS_LEFT ? "warn" : "neutral";
  let label = t("daysLeft.days", { count: days });
  if (days === 0) {
    label = t("daysLeft.today");
  }
  return <Badge tone={tone}>{label}</Badge>;
}
