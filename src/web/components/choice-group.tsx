import { useId, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "../lib/cx";
import { nextRadioValue } from "../lib/radio";
import { RequiredMark } from "./fields";

export interface ChoiceOption<Value extends string> {
  value: Value;
  label: string;
  /** A second, quieter line under the label. */
  description?: string;
  /** A small leading visual: an icon or a flag. */
  icon?: ReactNode;
}

interface ChoiceGroupProps<Value extends string> {
  /** Option ids are `${id}-${value}`, so a form can move focus to the first option. */
  id?: string;
  label: string;
  hint?: ReactNode;
  error?: string | null;
  required?: boolean;
  /** Null while nothing is chosen yet. */
  value: Value | null;
  options: ChoiceOption<Value>[];
  onChange: (value: Value) => void;
  /** "stack" is one option per row. "grid" puts two or three on a row and wraps. */
  layout?: "stack" | "grid";
}

/**
 * A radio group of cards, for options that need a description or are too long
 * for Segmented. Arrow keys move between options.
 */
export function ChoiceGroup<Value extends string>({
  id,
  label,
  hint,
  error,
  required = false,
  value,
  options,
  onChange,
  layout = "stack",
}: ChoiceGroupProps<Value>) {
  const generatedId = useId();
  const groupId = id ?? generatedId;
  const labelId = `${groupId}-label`;
  const messageId = error ? `${groupId}-error` : `${groupId}-hint`;
  const values = options.map((option) => option.value);
  const optionsClass = layout === "grid" ? "grid grid-cols-1 gap-3 @xs:grid-cols-2 @xl:grid-cols-3" : "flex flex-col gap-2";

  function optionId(optionValue: Value): string {
    return `${groupId}-${optionValue}`;
  }

  /** With nothing chosen yet, the first option is where Tab lands. */
  function canTabTo(optionValue: Value): boolean {
    if (value === null) {
      return optionValue === values[0];
    }
    return optionValue === value;
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const next = nextRadioValue(event.key, values, value);
    if (next === null) {
      return;
    }
    event.preventDefault();
    onChange(next);
    document.getElementById(optionId(next))?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-labelledby={labelId}
      aria-describedby={error || hint ? messageId : undefined}
      aria-required={required || undefined}
      aria-invalid={error ? true : undefined}
      className="@container flex min-w-0 flex-col gap-2"
    >
      <span id={labelId} className="text-[13px] font-medium text-ink">
        {label}
        {required ? <RequiredMark /> : null}
      </span>
      <div className={optionsClass}>
        {options.map((option) => (
          <ChoiceCard
            key={option.value}
            id={optionId(option.value)}
            option={option}
            selected={option.value === value}
            canTabTo={canTabTo(option.value)}
            onSelect={() => onChange(option.value)}
            onKeyDown={onKeyDown}
          />
        ))}
      </div>
      {error ? (
        <p id={`${groupId}-error`} role="alert" className="text-[13px] text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${groupId}-hint`} className="text-[13px] text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

interface ChoiceCardProps<Value extends string> {
  id: string;
  option: ChoiceOption<Value>;
  selected: boolean;
  canTabTo: boolean;
  onSelect: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
}

function ChoiceCard<Value extends string>({ id, option, selected, canTabTo, onSelect, onKeyDown }: ChoiceCardProps<Value>) {
  const labelWeight = option.description ? "font-medium" : "";
  return (
    <button
      id={id}
      type="button"
      role="radio"
      aria-checked={selected}
      tabIndex={canTabTo ? 0 : -1}
      onClick={onSelect}
      onKeyDown={onKeyDown}
      className={cx(
        "flex items-start gap-3 rounded-control border p-3 text-left text-ink transition-colors focus-visible:shadow-focus focus-visible:outline-none",
        selected ? "border-brand-500 bg-brand-50" : "border-line-strong bg-surface hover:border-muted",
      )}
    >
      <span className={cx("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border", selected ? "border-brand-500" : "border-line-strong")}>
        {selected ? <span className="size-2 rounded-full bg-brand-500" /> : null}
      </span>
      {option.icon ? <span className="mt-0.5 shrink-0 text-muted">{option.icon}</span> : null}
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className={labelWeight}>{option.label}</span>
        {option.description ? <span className="text-[13px] text-muted">{option.description}</span> : null}
      </span>
    </button>
  );
}
