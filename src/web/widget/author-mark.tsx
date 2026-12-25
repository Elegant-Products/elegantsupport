import { Sparkles } from "lucide-react";
import { cx } from "../lib/cx";
import { initials } from "../lib/format";

interface AuthorMarkProps {
  name: string;
  ai: boolean;
  brandColor: string;
  /** Small beside a message, large on the open chat's card and the pop-up. */
  size?: "small" | "large";
}

/** Who wrote a reply: a teammate's initials, or the AI teammate's sparkle. Decoration: the name sits beside it. */
export function AuthorMark({ name, ai, brandColor, size = "small" }: AuthorMarkProps) {
  const sizeClass = size === "large" ? "size-10 text-[14px]" : "size-7 text-[10px]";
  if (ai) {
    return (
      <span
        className={cx("flex shrink-0 items-center justify-center rounded-full text-white", sizeClass)}
        style={{ backgroundColor: brandColor }}
        aria-hidden="true"
      >
        <Sparkles className={size === "large" ? "size-5" : "size-3.5"} />
      </span>
    );
  }
  return (
    <span className={cx("flex shrink-0 items-center justify-center rounded-full bg-widget-text font-semibold text-white", sizeClass)} aria-hidden="true">
      {initials(name)}
    </span>
  );
}
