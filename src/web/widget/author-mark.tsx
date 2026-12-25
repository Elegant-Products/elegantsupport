import { useState } from "react";
import { Sparkles } from "lucide-react";
import { cx } from "../lib/cx";
import { initials } from "../lib/format";

type MarkSize = "small" | "medium" | "large" | "huge";

interface AuthorMarkProps {
  name: string;
  ai: boolean;
  /** The teammate's photo; null shows their initials. */
  photoUrl: string | null;
  brandColor: string;
  /** Small beside a message, medium over the chat, large on the open chat's card and the pop-up, huge on Home. */
  size?: MarkSize;
}

const markSizes: Record<MarkSize, string> = {
  small: "size-7 text-[10px]",
  medium: "size-9 text-[13px]",
  large: "size-10 text-[14px]",
  huge: "size-12 text-[16px]",
};

/** Who wrote a reply: a teammate's photo or initials, or the AI teammate's sparkle. Decoration: the name sits beside it. */
export function AuthorMark({ name, ai, photoUrl, brandColor, size = "small" }: AuthorMarkProps) {
  // The address that failed to load, so a new photo gets its own try.
  const [failedPhotoUrl, setFailedPhotoUrl] = useState<string | null>(null);
  const sizeClass = markSizes[size];
  if (ai) {
    return (
      <span
        className={cx("flex shrink-0 items-center justify-center rounded-full text-white", sizeClass)}
        style={{ backgroundColor: brandColor }}
        aria-hidden="true"
      >
        <Sparkles className="size-1/2" />
      </span>
    );
  }
  if (photoUrl && photoUrl !== failedPhotoUrl) {
    return <img src={photoUrl} alt="" onError={() => setFailedPhotoUrl(photoUrl)} className={cx("shrink-0 rounded-full object-cover", sizeClass)} />;
  }
  return (
    <span className={cx("flex shrink-0 items-center justify-center rounded-full bg-widget-text font-semibold text-white", sizeClass)} aria-hidden="true">
      {initials(name)}
    </span>
  );
}
