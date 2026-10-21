import { useId, type ComponentProps, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, Search } from "lucide-react";
import { cx } from "../lib/cx";

/**
 * Text fields, text areas and selects. Every field on every page is one of
 * these. Pass `compact` inside toolbars, filter bars and table rows; never
 * restyle a field's height, padding, border or background from a page.
 */

const controlBase =
  "w-full rounded-control border bg-surface text-ink placeholder:text-faint transition-[border-color,box-shadow] duration-150 " +
  "focus:border-brand-500 focus:shadow-focus focus:outline-none disabled:cursor-not-allowed disabled:bg-sunken disabled:text-faint";

function borderFor(hasError: boolean): string {
  return hasError ? "border-danger" : "border-line-strong hover:border-muted";
}

/** The asterisk after a required field's label, plus the same words for screen readers. */
export function RequiredMark() {
  const { t } = useTranslation();
  return (
    <>
      <span className="ml-1 text-brand-ink" aria-hidden="true">
        *
      </span>
      <span className="sr-only"> ({t("states.required")})</span>
    </>
  );
}

interface FieldShellProps {
  id: string;
  label?: string;
  hint?: ReactNode;
  error?: string | null;
  required?: boolean;
  counter?: ReactNode;
  labelAside?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Label, hint, error and character count around a control. `labelAside` sits at the end of the label row. */
function FieldShell({ id, label, hint, error, required, counter, labelAside, children, className }: FieldShellProps) {
  return (
    <div className={cx("flex min-w-0 flex-col gap-1.5", className)}>
      {label ? (
        <div className="flex items-center justify-between gap-2">
          <label htmlFor={id} className="text-[13px] font-medium text-ink">
            {label}
            {required ? <RequiredMark /> : null}
          </label>
          <div className="flex items-center gap-3">
            {labelAside}
            {counter}
          </div>
        </div>
      ) : null}
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-[13px] text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-[13px] text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function describedBy(id: string, error?: string | null, hint?: ReactNode): string | undefined {
  if (error) {
    return `${id}-error`;
  }
  return hint ? `${id}-hint` : undefined;
}

interface TextInputProps extends Omit<ComponentProps<"input">, "size"> {
  label?: string;
  hint?: ReactNode;
  error?: string | null;
  compact?: boolean;
  /** Adds a search icon and a search input type. */
  search?: boolean;
  leading?: ReactNode;
  trailing?: ReactNode;
  /** Shown at the end of the label row, next to the character counter. Needs a `label`. */
  labelAside?: ReactNode;
  fieldClassName?: string;
}

export function TextInput({
  label,
  hint,
  error,
  compact = false,
  search = false,
  leading,
  trailing,
  labelAside,
  required,
  id,
  fieldClassName,
  className,
  maxLength,
  value,
  ...rest
}: TextInputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const leadingIcon = search ? <Search className="size-4" aria-hidden="true" /> : leading;
  const length = typeof value === "string" ? value.length : 0;
  const counter = maxLength && label ? <CharacterCount length={length} max={maxLength} /> : null;

  return (
    <FieldShell id={inputId} label={label} hint={hint} error={error} required={required} counter={counter} labelAside={labelAside} className={fieldClassName}>
      <div className="relative">
        {leadingIcon ? <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted">{leadingIcon}</span> : null}
        <input
          id={inputId}
          type={search ? "search" : "text"}
          required={required}
          maxLength={maxLength}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(inputId, error, hint)}
          className={cx(
            controlBase,
            borderFor(Boolean(error)),
            compact ? "h-control-sm text-[13px]" : "h-control text-sm",
            leadingIcon ? "pl-9" : "pl-3",
            trailing ? "pr-10" : "pr-3",
            className,
          )}
          {...rest}
        />
        {trailing ? <span className="absolute inset-y-0 right-1 flex items-center">{trailing}</span> : null}
      </div>
    </FieldShell>
  );
}

interface TextareaProps extends ComponentProps<"textarea"> {
  label?: string;
  hint?: ReactNode;
  error?: string | null;
  /** Shown at the end of the label row, next to the character counter. Needs a `label`. */
  labelAside?: ReactNode;
  fieldClassName?: string;
}

export function Textarea({ label, hint, error, labelAside, required, id, fieldClassName, className, maxLength, value, rows = 4, ...rest }: TextareaProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const length = typeof value === "string" ? value.length : 0;
  const counter = maxLength && label ? <CharacterCount length={length} max={maxLength} /> : null;

  return (
    <FieldShell id={inputId} label={label} hint={hint} error={error} required={required} counter={counter} labelAside={labelAside} className={fieldClassName}>
      <textarea
        id={inputId}
        rows={rows}
        required={required}
        maxLength={maxLength}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(inputId, error, hint)}
        className={cx(controlBase, borderFor(Boolean(error)), "resize-y px-3 py-2.5 text-sm leading-relaxed", className)}
        {...rest}
      />
    </FieldShell>
  );
}

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectProps extends Omit<ComponentProps<"select">, "size"> {
  label?: string;
  hint?: ReactNode;
  error?: string | null;
  compact?: boolean;
  options: SelectOption[];
  /** Shown at the end of the label row. Needs a `label`. */
  labelAside?: ReactNode;
  fieldClassName?: string;
}

/** A native select, so it works with the keyboard and screen readers everywhere. */
export function Select({ label, hint, error, labelAside, compact = false, options, required, id, fieldClassName, className, ...rest }: SelectProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;

  return (
    <FieldShell id={selectId} label={label} hint={hint} error={error} required={required} labelAside={labelAside} className={fieldClassName}>
      <div className="relative">
        <select
          id={selectId}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(selectId, error, hint)}
          className={cx(
            controlBase,
            borderFor(Boolean(error)),
            "cursor-pointer appearance-none pr-9 pl-3",
            compact ? "h-control-sm text-[13px]" : "h-control text-sm",
            className,
          )}
          {...rest}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
      </div>
    </FieldShell>
  );
}

function CharacterCount({ length, max }: { length: number; max: number }) {
  const nearLimit = length > max * 0.9;
  return (
    <span className={cx("text-xs tabular-nums", nearLimit ? "text-warn" : "text-muted")} aria-live="polite">
      {length}/{max}
    </span>
  );
}
