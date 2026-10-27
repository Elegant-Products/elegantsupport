import { useId, type KeyboardEvent, type ReactNode } from "react";
import { Check, Minus } from "lucide-react";
import { cx } from "../lib/cx";
import { nextRadioValue } from "../lib/radio";
import { focusField } from "../lib/validation";

interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  /** Only screen readers hear the label, for a box whose meaning comes from its row and column, like a cell in a grid of settings. */
  hideLabel?: boolean;
}

export function Checkbox({ checked, onChange, label, description, disabled = false, hideLabel = false }: CheckboxProps) {
  const inputId = useId();
  return (
    <label htmlFor={inputId} className={cx("flex items-start", !hideLabel && "gap-2.5", disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer")}>
      <span className="relative mt-0.5 flex size-4 shrink-0">
        <input
          id={inputId}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          className="peer size-4 cursor-pointer appearance-none rounded border border-line-strong bg-surface checked:border-brand-500 checked:bg-brand-500 focus-visible:shadow-focus"
        />
        <Check
          className="pointer-events-none absolute inset-0 m-auto size-3 text-white opacity-0 peer-checked:opacity-100"
          strokeWidth={3}
          aria-hidden="true"
        />
      </span>
      <span className={cx("flex flex-col gap-0.5", hideLabel && "sr-only")}>
        <span className="text-ink">{label}</span>
        {description ? <span className="text-[13px] text-muted">{description}</span> : null}
      </span>
    </label>
  );
}

// ---------- SelectionCheckbox ----------

/** Some of the items it stands for are selected. */
export type SelectionState = boolean | "some";

interface SelectionCheckboxProps {
  checked: SelectionState;
  /** Read by screen readers, e.g. "Select #1031"; there is no visible label. */
  label: string;
  /** `shiftKey` is true for a Shift-click, which lists use to select a range. */
  onToggle: (shiftKey: boolean) => void;
  className?: string;
}

function selectionBoxClasses(checked: SelectionState): string {
  if (checked === false) {
    return "border-line-strong bg-surface";
  }
  return "border-brand-500 bg-brand-500";
}

/**
 * A checkbox with no visible label, for picking rows in a list. It can also
 * show "some" (a dash), for a header box when part of the list is selected.
 */
export function SelectionCheckbox({ checked, label, onToggle, className }: SelectionCheckboxProps) {
  let ariaChecked: boolean | "mixed" = checked === true;
  if (checked === "some") {
    ariaChecked = "mixed";
  }
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={ariaChecked}
      aria-label={label}
      title={label}
      onClick={(event) => onToggle(event.shiftKey)}
      className={cx(
        "flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md focus-visible:shadow-focus focus-visible:outline-none",
        className,
      )}
    >
      <span className={cx("flex size-4 items-center justify-center rounded border text-white", selectionBoxClasses(checked))}>
        {checked === true ? <Check className="size-3" strokeWidth={3} aria-hidden="true" /> : null}
        {checked === "some" ? <Minus className="size-3" strokeWidth={3} aria-hidden="true" /> : null}
      </span>
    </button>
  );
}

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}

/** An on/off setting that takes effect straight away. */
export function Switch({ checked, onChange, label, description, disabled = false }: SwitchProps) {
  const labelId = useId();
  return (
    <div className={cx("flex items-start justify-between gap-4", disabled && "opacity-60")}>
      <span className="flex flex-col gap-0.5">
        <span id={labelId} className="font-medium text-ink">
          {label}
        </span>
        {description ? <span className="text-[13px] text-muted">{description}</span> : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx(
          // The invisible ::before widens the tap target to 40px around the small track.
          "relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-150 before:absolute before:-inset-2.5 disabled:cursor-not-allowed",
          checked ? "bg-brand-500" : "bg-line-strong",
        )}
      >
        <span
          className={cx(
            "inline-block size-4 rounded-full bg-white shadow transition-transform duration-150",
            checked ? "translate-x-[18px]" : "translate-x-0.5",
          )}
        />
      </button>
    </div>
  );
}

interface SegmentedProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: Array<{ value: T; label: string }>;
  label: string;
}

/** Two to four mutually exclusive options shown side by side. Arrow keys move between them. On phones the track is taller, so each option is a 40px tap target. */
export function Segmented<T extends string>({ value, onChange, options, label }: SegmentedProps<T>) {
  const groupId = useId();
  const values = options.map((option) => option.value);

  function optionId(optionValue: T): string {
    return `${groupId}-${optionValue}`;
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const next = nextRadioValue(event.key, values, value);
    if (next === null) {
      return;
    }
    event.preventDefault();
    onChange(next);
    focusField(optionId(next));
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex h-control-sm items-center gap-0.5 self-start rounded-control border border-line bg-sunken p-0.5 max-sm:h-11.5"
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            id={optionId(option.value)}
            type="button"
            role="radio"
            aria-checked={selected}
            // Only the chosen option is a Tab stop; the arrow keys move within the group.
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={onKeyDown}
            className={cx(
              "h-full rounded-[6px] px-3 text-[13px] font-medium transition-colors duration-150 focus-visible:shadow-focus focus-visible:outline-none",
              selected ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
