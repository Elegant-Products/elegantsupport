import { useId, type ButtonHTMLAttributes, type CSSProperties, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, LoaderCircle } from "lucide-react";
import { cx } from "../lib/cx";

/**
 * The widget's own small set of controls. The widget sits on customers'
 * websites, so it always looks light and takes its accent from the
 * workspace's brand colour, never from an agent's dashboard theme.
 * The dashboard's preview and widget.js (embed/) both draw them.
 */

const fieldClasses =
  "w-full rounded-[10px] border border-widget-field bg-widget-bg px-3 text-[14px] text-widget-text placeholder:text-widget-muted focus:border-widget-muted focus:outline-none focus-visible:shadow-none";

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
      <label htmlFor={id} className="text-[13px] font-medium text-widget-text">
        {label}
        {required ? <span aria-hidden="true"> *</span> : null}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-[13px] text-[var(--es-red)]">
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
      <input id={id} required={required} aria-invalid={error ? true : undefined} className={cx(fieldClasses, "h-[42px]")} {...rest} />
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

type WidgetButtonVariant = "solid" | "plain" | "link";

const buttonVariantClasses: Record<WidgetButtonVariant, string> = {
  solid: "h-10 px-4 text-[14px] text-white hover:opacity-90",
  plain: "h-10 px-4 text-[14px] hover:bg-widget-sunken",
  link: "h-8 text-[13px] hover:underline",
};

interface WidgetButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  brandColor: string;
  variant?: WidgetButtonVariant;
  /** A spinner inside the button while its action runs; pressing it again does nothing. */
  loading?: boolean;
}

/** Solid buttons use the brand colour with white text; plain ones are text-only; links line up with the text around them. */
export function WidgetButton({ brandColor, variant = "solid", loading = false, className, type = "button", onClick, children, ...rest }: WidgetButtonProps) {
  const solidStyle: CSSProperties = { backgroundColor: brandColor };
  const isSolid = variant === "solid";
  return (
    <button
      type={type}
      style={isSolid ? solidStyle : { color: brandColor }}
      aria-busy={loading ? true : undefined}
      onClick={loading ? (event) => event.preventDefault() : onClick}
      className={cx("inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold transition-opacity", buttonVariantClasses[variant], className)}
      {...rest}
    >
      {loading ? <WidgetSpinner /> : null}
      {children}
    </button>
  );
}

/** A small turning circle, beside text that says what's happening. */
export function WidgetSpinner() {
  return <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden="true" />;
}

/** What failed, and Try again, in place of what couldn't load. */
export function WidgetFailure({ message, brandColor, onRetry }: { message: string; brandColor: string; onRetry: () => void }) {
  const { t } = useTranslation("widget");
  return (
    <div role="alert" className="flex flex-col items-start gap-1">
      <p className="text-[14px] text-widget-muted">{message}</p>
      <WidgetButton brandColor={brandColor} variant="link" onClick={onRetry}>
        {t("tryAgain")}
      </WidgetButton>
    </div>
  );
}

/** "← Back" at the top of a widget screen. */
export function WidgetBackButton({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation("widget");
  return (
    <button
      type="button"
      onClick={onBack}
      className="inline-flex w-fit items-center gap-1.5 text-[14px] font-semibold text-widget-muted hover:text-widget-text"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      {t("back")}
    </button>
  );
}
