import { comboLabels, formatCombo } from "../shortcuts/format";
import { cx } from "../lib/cx";

/**
 * A keyboard combo as key caps: ⌘ K on a Mac, Ctrl K elsewhere. Screen
 * readers hear the whole combo once ("⌘K", "Ctrl+K").
 */
export function Keys({ combo, className }: { combo: string; className?: string }) {
  const labels = comboLabels(combo);
  if (labels.length === 0) {
    return null;
  }
  return (
    <span className={cx("inline-flex items-center gap-0.5", className)} aria-label={formatCombo(combo)} role="img">
      {labels.map((label, index) => (
        <kbd
          key={index}
          aria-hidden="true"
          className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-line bg-sunken px-1 font-sans text-[11px] leading-none font-medium text-muted"
        >
          {label}
        </kbd>
      ))}
    </span>
  );
}
