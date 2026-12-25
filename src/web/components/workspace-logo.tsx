import { useState } from "react";
import { readableShade } from "../lib/color";
import { cx } from "../lib/cx";
import { initials } from "../lib/format";

interface WorkspaceLogoProps {
  name: string;
  /** The uploaded logo; null shows the initials. */
  logoUrl: string | null;
  /** The workspace's brand colour; the initials are a readable shade of it. */
  brandColor: string;
  /** Large in the widget's headers. */
  size?: "small" | "large";
}

/**
 * The workspace's mark on a white tile, for the help centre's and the
 * widget's brand-coloured headers: its logo when one is set (a wide logo
 * makes the tile wider), otherwise its initials. Decoration: the name always
 * sits beside it.
 */
export function WorkspaceLogo({ name, logoUrl, brandColor, size = "small" }: WorkspaceLogoProps) {
  // The address that failed to load, so a new logo gets its own try.
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
  if (logoUrl && logoUrl !== failedLogoUrl) {
    return (
      <span className={cx("flex max-w-32 shrink-0 items-center rounded-control bg-white p-1", size === "large" ? "h-9" : "h-8")} aria-hidden="true">
        <img src={logoUrl} alt="" onError={() => setFailedLogoUrl(logoUrl)} className="h-full w-auto max-w-full object-contain" />
      </span>
    );
  }
  return (
    <span
      className={cx(
        "flex shrink-0 items-center justify-center rounded-control bg-white font-bold",
        size === "large" ? "size-9 text-[14px]" : "size-8 text-[13px]",
      )}
      style={{ color: readableShade(brandColor) }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}
