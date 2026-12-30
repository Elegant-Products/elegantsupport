import { cx } from "../lib/cx";

/** The sidebar's count badges: at the end of a row, or on an icon's corner. */

/** The count at the end of a row, full width only. */
export function InlineCount({ count }: { count: number }) {
  return <span className="rounded-full bg-white px-1.5 text-[11px] leading-5 font-semibold text-deep tabular-nums rail:hidden">{count}</span>;
}

/** The count on an icon's top-right corner. The icon's parent is `relative`. A row that has an InlineCount shows this one only on the collapsed rail. */
export function IconCount({ count, railOnly }: { count: number; railOnly: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        "absolute -top-1.5 h-4 min-w-4 items-center justify-center rounded-full bg-white px-1 text-[10px] leading-none font-semibold text-deep tabular-nums",
        railOnly ? "-right-2.5 hidden rail:flex" : "-right-1.5 flex",
      )}
    >
      {count}
    </span>
  );
}
