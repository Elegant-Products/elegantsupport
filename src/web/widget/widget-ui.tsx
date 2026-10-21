import { useId, type ButtonHTMLAttributes, type CSSProperties, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft } from "lucide-react";
import { cx } from "../lib/cx";

/**
 * The widget's own small set of controls. The widget sits on customers'
 * websites, so it always looks light and takes its accent from the
 * workspace's brand colour, never from an agent's dashboard theme.
 * The production widget will be a separate small bundle; these show its design.
 */

const fieldClasses =
  "w-full rounded-lg border border-widget-line bg-widget-bg px-3 text-[13px] text-widget-text placeholder:text-widget-muted focus:border-widget-muted focus:outline-none focus-visible:shadow-none";

interface WidgetFieldShellProps {
  id: string;
  label: string;
  required: boolean;
  error?: string | null;
  children: ReactNode;
}

function WidgetFieldShell({ id, label, required, error, children }: WidgetFieldShellProps) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-widget-text">
        {label}
        {required ? <span aria-hidden="true"> *</span> : null}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-xs text-[var(--es-red)]">
          {error}
        </p>
      ) : null}
    </div>
  );
}

interface WidgetInputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string | null;
}

export function WidgetInput({ label, error, required = false, ...rest }: WidgetInputProps) {
  const id = useId();
  return (
    <WidgetFieldShell id={id} label={label} required={required} error={error}>
      <input id={id} required={required} aria-invalid={error ? true : undefined} className={cx(fieldClasses, "h-9")} {...rest} />
    </WidgetFieldShell>
  );
}

interface WidgetTextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  error?: string | null;
}

export function WidgetTextarea({ label, error, required = false, ...rest }: WidgetTextareaProps) {
  const id = useId();
  return (
    <WidgetFieldShell id={id} label={label} required={required} error={error}>
      <textarea id={id} required={required} aria-invalid={error ? true : undefined} rows={4} className={cx(fieldClasses, "resize-none py-2")} {...rest} />
    </WidgetFieldShell>
  );
}

interface WidgetButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  brandColor: string;
  variant?: "solid" | "plain";
}

/** Solid buttons use the brand colour with white text; plain ones are text-only. */
export function WidgetButton({ brandColor, variant = "solid", className, type = "button", children, ...rest }: WidgetButtonProps) {
  const solidStyle: CSSProperties = { backgroundColor: brandColor };
  const isSolid = variant === "solid";
  return (
    <button
      type={type}
      style={isSolid ? solidStyle : { color: brandColor }}
      className={cx(
        "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3.5 text-[13px] font-medium transition-opacity hover:opacity-90",
        isSolid ? "text-white" : "bg-transparent hover:bg-widget-sunken",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

/** "← Back" at the top of a widget screen. */
export function WidgetBackButton({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation("widget");
  return (
    <button type="button" onClick={onBack} className="inline-flex w-fit items-center gap-1 text-xs font-medium text-widget-muted hover:text-widget-text">
      <ArrowLeft className="size-3.5" aria-hidden="true" />
      {t("back")}
    </button>
  );
}
