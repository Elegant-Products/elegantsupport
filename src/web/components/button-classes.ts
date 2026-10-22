import { cx } from "../lib/cx";
import { phoneTapHeight } from "./tap-area";

/**
 * How a button looks, as class names: Button, ButtonLink and DownloadLink use
 * them, and so do the help centre's pages the Worker renders, so a button
 * looks the same everywhere. No React here, so the Worker can import it.
 */

/** `pill` is a small rounded pill with a muted fill, like "⌄ 3 updates". It has one size of its own, so `size` doesn't change it. */
export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "pill";
export type ButtonSize = "default" | "small";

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
export function buttonClasses(variant: ButtonVariant, size: ButtonSize, className: string | undefined): string {
  return cx(
    // Relative, so a ShortcutHint badge can sit on the corner.
    "relative inline-flex shrink-0 items-center justify-center border whitespace-nowrap",
    "transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50",
    variantClasses[variant],
    shapeClasses(variant, size),
    className,
  );
}
