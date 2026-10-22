import type { Ref } from "react";
import { useTranslation } from "react-i18next";
import { MessageCircle, X } from "lucide-react";
import { cx } from "../lib/cx";

interface LauncherProps {
  brandColor: string;
  /** The settings' label; empty shows only the icon. */
  label: string;
  open: boolean;
  onToggle: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
}

/** The round button in the corner that opens and closes the widget. */
export function Launcher({ brandColor, label, open, onToggle, buttonRef }: LauncherProps) {
  const { t } = useTranslation("widget");
  let accessibleName = label || t("open");
  if (open) {
    accessibleName = t("close");
  }
  const showsLabel = !open && label !== "";
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-label={accessibleName}
      style={{ backgroundColor: brandColor }}
      className={cx(
        "inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full text-sm font-medium text-white shadow-menu transition-transform hover:scale-[1.03]",
        showsLabel ? "px-5" : "w-12",
      )}
    >
      {open ? <X className="size-5" aria-hidden="true" /> : <MessageCircle className="size-5" aria-hidden="true" />}
      {showsLabel ? <span>{label}</span> : null}
    </button>
  );
}
