import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";
import { Link } from "react-router";
import { cx } from "../lib/cx";
import { mobileApp } from "../lib/native-app";
import { buttonClasses, type ButtonSize, type ButtonVariant } from "./button-classes";
import { ShareFileButton } from "./share-file-button";
import { Spinner } from "./states";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner inside the button and blocks repeat clicks. */
  loading?: boolean;
  icon?: ReactNode;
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

/** Looks like a Button but downloads a file. In the mobile app it opens the phone's share sheet instead. */
export function DownloadLink({ variant = "secondary", size = "default", icon, className, children, href, fileName, label }: DownloadLinkProps) {
  if (mobileApp) {
    return (
      <ShareFileButton app={mobileApp} href={href} fileName={fileName} label={label} variant={variant} size={size} icon={icon} className={className}>
        {children}
      </ShareFileButton>
    );
  }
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
