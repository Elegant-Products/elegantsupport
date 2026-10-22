import { Check } from "lucide-react";
import { cx } from "../lib/cx";
import type { SelectOption } from "./select";

/** One option in an open Select or MultiSelect list. */

interface OptionRowProps<Value extends string> {
  id: string;
  option: SelectOption<Value>;
  multiple: boolean;
  selected: boolean;
  active: boolean;
  onHover: () => void;
  onPick: () => void;
}

export function OptionRow<Value extends string>({ id, option, multiple, selected, active, onHover, onPick }: OptionRowProps<Value>) {
  return (
    <div
      id={id}
      role="option"
      aria-selected={selected}
      aria-disabled={option.disabled || undefined}
      onMouseMove={onHover}
      // Keep focus in the search box or list while clicking.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onPick}
      className={cx(
        "flex min-h-9 cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] max-sm:min-h-10",
        active && "bg-sunken",
        option.disabled && "cursor-not-allowed opacity-50",
      )}
    >
      {multiple ? <CheckboxMark checked={selected} /> : null}
      {option.icon ? <span className="flex shrink-0 text-muted">{option.icon}</span> : null}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={cx("truncate", selected ? "font-medium text-ink" : "text-text")}>{option.label}</span>
        {option.description ? <span className="truncate text-xs text-muted">{option.description}</span> : null}
      </span>
      {!multiple && selected ? <Check className="size-4 shrink-0 text-brand-ink" aria-hidden="true" /> : null}
    </div>
  );
}

function CheckboxMark({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        "flex size-4 shrink-0 items-center justify-center rounded border",
        checked ? "border-brand-500 bg-brand-500 text-white" : "border-line-strong bg-surface",
      )}
    >
      {checked ? <Check className="size-3" strokeWidth={3} /> : null}
    </span>
  );
}
