import type { Ref } from "react";
import { useTranslation } from "react-i18next";
import { MessageCircle, X } from "lucide-react";
import { cx } from "../lib/cx";
import { UnreadBadge } from "./unread-badge";

interface LauncherProps {
  brandColor: string;
  /** The settings' label; empty shows only the icon. */
  label: string;
  open: boolean;
  /** Replies the customer hasn't seen. */
  unread: number;
  /** While the widget is enlarged it covers the launcher: out of sight, but still there to take the focus back on closing. */
  covered: boolean;
  onToggle: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
}

/** The round button in the corner that opens and closes the widget. */
export function Launcher({ brandColor, label, open, unread, covered, onToggle, buttonRef }: LauncherProps) {
  const { t } = useTranslation("widget");
  let accessibleName = label || t("open");
  if (open) {
    accessibleName = t("close");
  }
  if (unread > 0) {
    accessibleName = `${accessibleName}, ${t("unread", { count: unread })}`;
  }
  const showsLabel = !open && label !== "";
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-label={accessibleName}
      tabIndex={covered ? -1 : undefined}
      style={{ backgroundColor: brandColor }}
      className={cx(
        "relative inline-flex h-[54px] shrink-0 items-center justify-center gap-2 rounded-full text-[14px] font-semibold text-white shadow-[0_6px_18px_rgb(20_28_60/0.25)] transition-transform hover:scale-[1.03]",
        showsLabel ? "px-5" : "w-[54px]",
        covered && "opacity-0",
      )}
    >
      {open ? <X className="size-5" aria-hidden="true" /> : <MessageCircle className="size-5" aria-hidden="true" />}
      {showsLabel ? <span>{label}</span> : null}
      <UnreadBadge count={unread} className="absolute -top-1 -right-1 ring-2 ring-white" />
    </button>
  );
}
