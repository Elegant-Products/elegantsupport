import { useId, type ReactNode } from "react";
import { Check } from "lucide-react";
import { cx } from "../lib/cx";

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

/** Two to four mutually exclusive options shown side by side. On phones the track is taller, so each option is a 40px tap target. */
export function Segmented<T extends string>({ value, onChange, options, label }: SegmentedProps<T>) {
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
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={cx(
              "h-full rounded-[6px] px-3 text-[13px] font-medium transition-colors duration-150",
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
