import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";
import { Link } from "react-router";
import { cx } from "../lib/cx";
import { Spinner } from "./states";
import { phoneTapHeight } from "./tap-area";

/** `pill` is a small rounded pill with a muted fill, like "⌄ 3 updates". It has one size of its own, so `size` doesn't change it. */
type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "pill";
type ButtonSize = "default" | "small";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner inside the button and blocks repeat clicks. */
  loading?: boolean;
  icon?: ReactNode;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary: "bg-brand-500 text-white border-brand-500 hover:bg-brand-700 hover:border-brand-700 active:bg-deep",
  secondary: "bg-surface text-ink border-line-strong hover:bg-sunken active:bg-line",
  ghost: "bg-transparent text-text border-transparent hover:bg-sunken active:bg-line",
  danger: "bg-surface text-danger border-line-strong hover:bg-danger-bg hover:border-danger active:bg-danger-bg",
  pill: "bg-line text-text border-transparent hover:bg-line-strong hover:text-ink active:bg-line-strong",
};

const sizeClasses: Record<ButtonSize, string> = {
  default: "h-control px-4 text-sm gap-2",
  small: "h-control-sm px-3 text-[13px] gap-1.5",
};

/** The pill's own shape and size, with a full-height tap target on phones. */
const pillShapeClasses = cx("h-6 gap-1 rounded-full px-2.5 text-xs font-semibold", phoneTapHeight);

/** Height, padding, text size and corners: the pill has its own, every other variant follows `size`. */
function shapeClasses(variant: ButtonVariant, size: ButtonSize): string {
  if (variant === "pill") {
    return pillShapeClasses;
  }
  return cx("rounded-control font-medium", sizeClasses[size]);
}

/** The classes every button-looking control shares, so a Button and a ButtonLink can never drift apart. */
function buttonClasses(variant: ButtonVariant, size: ButtonSize, className: string | undefined): string {
  return cx(
    // Relative, so a ShortcutHint badge can sit on the corner.
    "relative inline-flex shrink-0 items-center justify-center border whitespace-nowrap",
    "transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50",
    variantClasses[variant],
    shapeClasses(variant, size),
    className,
  );
}

/** Pills and small buttons get the smaller spinner. */
function spinnerSize(variant: ButtonVariant, size: ButtonSize): number {
  if (variant === "pill" || size === "small") {
    return 14;
  }
  return 16;
}

/** The only action button in the app. Pages pick a variant and size; they never restyle it. */
export function Button({
  variant = "secondary",
  size = "default",
  loading = false,
  icon,
  disabled,
  className,
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={buttonClasses(variant, size, className)} {...rest}>
      {loading ? <Spinner size={spinnerSize(variant, size)} /> : icon}
      {children}
    </button>
  );
}

interface ButtonLinkLook {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  className?: string;
  children: ReactNode;
}

/**
 * Where a ButtonLink goes: a route inside the app (`to`, with optional router
 * `state` for the next page), or another site (`href`, opens in a new tab).
 */
type ButtonLinkTarget = { to: string; state?: unknown; href?: never } | { href: string; to?: never; state?: never };

type ButtonLinkProps = ButtonLinkLook & ButtonLinkTarget;

/** Looks like a Button but navigates. Use it instead of a Button whose click handler only changes the page. */
export function ButtonLink({ variant = "secondary", size = "default", icon, className, children, to, state, href }: ButtonLinkProps) {
  const classes = buttonClasses(variant, size, className);

  if (to !== undefined) {
    return (
      <Link to={to} state={state} className={classes}>
        {icon}
        {children}
      </Link>
    );
  }
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={classes}>
      {icon}
      {children}
    </a>
  );
}

interface DownloadLinkProps extends ButtonLinkLook {
  href: string;
  /** The name the file is saved under. */
  fileName: string;
  /** Read by screen readers instead of the visible text, e.g. "Download report.zip, 12 KB". */
  label?: string;
}

/** Looks like a Button but downloads a file. */
export function DownloadLink({ variant = "secondary", size = "default", icon, className, children, href, fileName, label }: DownloadLinkProps) {
  return (
    <a href={href} download={fileName} aria-label={label} className={buttonClasses(variant, size, className)}>
      {icon}
      {children}
    </a>
  );
}

interface IconButtonProps extends ComponentProps<"button"> {
  /** Read by screen readers and shown as a tooltip. */
  label: string;
  size?: ButtonSize;
  active?: boolean;
  /** Turns red on hover, for a destructive action like Delete forever. */
  danger?: boolean;
  /** For the dark sidebar: light icon, light hover. */
  onSidebar?: boolean;
  children: ReactNode;
}

function iconButtonColorClasses(danger: boolean, onSidebar: boolean): string {
  if (onSidebar) {
    return "text-side-muted hover:bg-side-hover hover:text-white";
  }
  if (danger) {
    return "text-muted hover:bg-danger-bg hover:text-danger";
  }
  return "text-muted hover:bg-sunken hover:text-ink";
}

/** A square button that holds only an icon. */
export function IconButton({
  label,
  size = "default",
  active = false,
  danger = false,
  onSidebar = false,
  className,
  children,
  type = "button",
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      aria-pressed={active || undefined}
      className={cx(
        "relative inline-flex shrink-0 items-center justify-center rounded-control transition-colors duration-150",
        "active:bg-line disabled:cursor-not-allowed disabled:opacity-50",
        iconButtonColorClasses(danger, onSidebar),
        active && "bg-brand-50 text-brand-ink",
        size === "small" ? "size-control-sm" : "size-control",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
