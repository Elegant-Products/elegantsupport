import { useTranslation } from "react-i18next";
import { cx } from "../lib/cx";

/** More than this shows as "9+". */
const MOST_SHOWN = 9;

/** How many replies the customer hasn't seen, on a red dot. Nothing when they've seen them all. */
export function UnreadBadge({ count, className }: { count: number; className?: string }) {
  const { t } = useTranslation("widget");
  if (count === 0) {
    return null;
  }
  const shown = count > MOST_SHOWN ? `${MOST_SHOWN}+` : String(count);
  return (
    <span
      className={cx(
        "flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[var(--es-red)] px-1 text-[11px] font-semibold text-white",
        className,
      )}
    >
      <span aria-hidden="true">{shown}</span>
      <span className="sr-only">{t("unread", { count })}</span>
    </span>
  );
}
