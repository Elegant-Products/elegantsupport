import { useId, type ComponentProps, type ReactNode } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Search } from "lucide-react";
import { cx } from "../lib/cx";
import { borderFor, boxAroundControl, controlBase } from "./field-classes";

/**
 * Text fields and text areas (dropdowns live in select.tsx). Every field on
 * every page is one of these. Pass `compact` inside toolbars, filter bars and table rows; never
 * restyle a field's height, padding, border or background from a page.
 */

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
export function FieldShell({ id, label, hint, error, required, counter, labelAside, children, className }: FieldShellProps) {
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
      <FieldMessage id={id} error={error} hint={hint} />
    </div>
  );
}

/** The line under a control: its error when it has one, otherwise its hint. The ids are the ones describedBy() points to. */
export function FieldMessage({ id, error, hint }: { id: string; error?: string | null; hint?: ReactNode }) {
  if (error) {
    return (
      <p id={`${id}-error`} role="alert" className="text-[13px] text-danger">
        {error}
      </p>
    );
  }
  if (hint) {
    return (
      <p id={`${id}-hint`} className="text-[13px] text-muted">
        {hint}
      </p>
    );
  }
  return null;
}

/** The id of the line under a control, for its aria-describedby. */
export function describedBy(id: string, error?: string | null, hint?: ReactNode): string | undefined {
  if (error) {
    return `${id}-error`;
  }
  return hint ? `${id}-hint` : undefined;
}

interface TextInputProps extends Omit<ComponentProps<"input">, "size"> {
  label?: string;
  hint?: ReactNode;
  error?: string | null;
  /**
   * Marks the field as wrong when its message shows somewhere else, like one
   * message under a row of fields. Give the message's id as aria-describedby.
   */
  invalid?: boolean;
  compact?: boolean;
  /** Adds a search icon and a search input type. */
  search?: boolean;
  trailing?: ReactNode;
  /** Shown at the end of the label row, next to the character counter. Needs a `label`. */
  labelAside?: ReactNode;
  fieldClassName?: string;
}

export function TextInput({
  label,
  hint,
  error,
  invalid = false,
  compact = false,
  search = false,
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
  const searchIcon = search ? <Search className="size-4" aria-hidden="true" /> : null;
  const length = typeof value === "string" ? value.length : 0;
  const counter = maxLength && label ? <CharacterCount length={length} max={maxLength} /> : null;
  const showsError = Boolean(error) || invalid;

  return (
    <FieldShell id={inputId} label={label} hint={hint} error={error} required={required} counter={counter} labelAside={labelAside} className={fieldClassName}>
      <div className="relative">
        {searchIcon ? <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted">{searchIcon}</span> : null}
        <input
          id={inputId}
          type={search ? "search" : "text"}
          required={required}
          maxLength={maxLength}
          value={value}
          aria-invalid={showsError ? true : undefined}
          aria-describedby={describedBy(inputId, error, hint)}
          className={cx(
            controlBase,
            borderFor(showsError),
            compact ? "h-control-sm text-[13px]" : "h-control text-sm",
            searchIcon ? "pl-9" : "pl-3",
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
  /** Small print inside the box, under the text, like the email signature a reply goes out with. */
  footer?: ReactNode;
  fieldClassName?: string;
}

export function Textarea({ label, hint, error, footer, required, id, fieldClassName, className, maxLength, value, rows = 4, ...rest }: TextareaProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const length = typeof value === "string" ? value.length : 0;
  const counter = maxLength && label ? <CharacterCount length={length} max={maxLength} /> : null;

  return (
    <FieldShell id={inputId} label={label} hint={hint} error={error} required={required} counter={counter} className={fieldClassName}>
      {/* The box has the border and the focus ring, so a footer sits inside them with the text. */}
      <div className={cx(boxAroundControl, borderFor(Boolean(error)))}>
        <textarea
          id={inputId}
          rows={rows}
          required={required}
          maxLength={maxLength}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(inputId, error, hint)}
          className={cx(
            "block w-full resize-y bg-transparent px-3 py-2.5 text-sm leading-relaxed text-ink placeholder:text-muted focus:outline-none",
            "disabled:cursor-not-allowed disabled:bg-sunken disabled:text-faint",
            className,
          )}
          {...rest}
        />
        {footer ? <div className="px-3 pb-2.5 text-xs text-muted">{footer}</div> : null}
      </div>
    </FieldShell>
  );
}

/** The counter turns amber past this share of the limit. */
const NEAR_LIMIT_SHARE = 0.9;

/** What a screen reader hears: nothing until the limit is close, then how many characters are left. */
function remainingAnnouncement(length: number, max: number, t: TFunction): string {
  if (length >= max) {
    return t("counter.limitReached");
  }
  return t("counter.remaining", { count: max - length });
}

function CharacterCount({ length, max }: { length: number; max: number }) {
  const { t } = useTranslation();
  const nearLimit = length > max * NEAR_LIMIT_SHARE;
  return (
    <>
      <span className={cx("text-xs tabular-nums", nearLimit ? "text-warn" : "text-muted")}>
        {length}/{max}
      </span>
      {/* Announcing every keystroke would talk over the typing, so this only fills in near the limit. */}
      <span className="sr-only" aria-live="polite">
        {nearLimit ? remainingAnnouncement(length, max, t) : ""}
      </span>
    </>
  );
}
