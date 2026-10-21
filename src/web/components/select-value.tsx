import { useTranslation } from "react-i18next";
import { cx } from "../lib/cx";
import type { SelectOption } from "./select";

/** What a closed Select or MultiSelect shows: the chosen option, or chips for the chosen options. */

export function SingleValue<Value extends string>({ option, placeholder }: { option: SelectOption<Value> | null; placeholder?: string }) {
  const { t } = useTranslation();
  if (!option) {
    return <span className="truncate text-faint">{placeholder ?? t("select.placeholder")}</span>;
  }
  return (
    <span className="flex min-w-0 items-center gap-2">
      {option.icon ? <span className="flex shrink-0 text-muted">{option.icon}</span> : null}
      <span className="truncate">{option.label}</span>
    </span>
  );
}

/** Up to two chips, then "+3 more". */
export function MultiValue<Value extends string>({
  options,
  placeholder,
  compact,
}: {
  options: SelectOption<Value>[];
  placeholder?: string;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  if (options.length === 0) {
    return <span className="truncate text-faint">{placeholder ?? t("select.placeholder")}</span>;
  }
  const shown = options.slice(0, 2);
  const hiddenCount = options.length - shown.length;
  return (
    <span className="flex min-w-0 items-center gap-1">
      {shown.map((option) => (
        <span
          key={option.value}
          className={cx("inline-flex max-w-40 items-center gap-1 rounded-full bg-sunken px-2 text-xs font-medium text-ink", compact ? "h-5" : "h-6")}
        >
          {option.icon ? <span className="flex shrink-0 text-muted">{option.icon}</span> : null}
          <span className="truncate">{option.label}</span>
        </span>
      ))}
      {hiddenCount > 0 ? <span className="shrink-0 text-xs text-muted">{t("select.more", { count: hiddenCount })}</span> : null}
    </span>
  );
}
