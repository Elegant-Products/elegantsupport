import { useTranslation } from "react-i18next";
import { Maximize2, Minimize2, X } from "lucide-react";
import { WorkspaceLogo } from "../components/workspace-logo";
import { cx } from "../lib/cx";
import { AwayNotice } from "./away-notice";

/** Whose widget it is, as its headers show it. */
export interface WidgetBrand {
  brandColor: string;
  workspaceName: string;
  /** The workspace's logo; null shows its initials. */
  logoUrl: string | null;
  helpCentreName: string;
  welcome: string;
  /** When the team is outside business hours, when it opens again; null while it is open. */
  awayUntil: Date | null;
}

/** The open widget's size, and what its header's buttons do. */
export interface WidgetFrame {
  enlarged: boolean;
  onToggleSize: () => void;
  onClose: () => void;
}

export function brandName(brand: WidgetBrand): string {
  return brand.helpCentreName || brand.workspaceName;
}

/** Enlarge (not on a phone, where the widget already fills the screen) and close. */
export function HeaderButtons({ frame, onBrand }: { frame: WidgetFrame; onBrand: boolean }) {
  const { t } = useTranslation("widget");
  const SizeIcon = frame.enlarged ? Minimize2 : Maximize2;
  const buttonClass = cx(
    "flex size-[34px] shrink-0 items-center justify-center rounded-lg",
    onBrand ? "hover:bg-white/15" : "text-widget-muted hover:bg-widget-sunken",
  );
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <button type="button" onClick={frame.onToggleSize} aria-label={frame.enlarged ? t("shrink") : t("enlarge")} className={cx(buttonClass, "max-sm:hidden")}>
        <SizeIcon className="size-[18px]" aria-hidden="true" />
      </button>
      <button type="button" onClick={frame.onClose} aria-label={t("close")} className={buttonClass}>
        <X className="size-[18px]" aria-hidden="true" />
      </button>
    </div>
  );
}

interface CompactHeaderProps {
  brand: WidgetBrand;
  /** The line beside the logo. */
  title: string;
  /** Null where another header beside this one has the buttons. */
  frame: WidgetFrame | null;
}

/** One row in the brand's colour: the logo, a line of text and the buttons. */
export function CompactHeader({ brand, title, frame }: CompactHeaderProps) {
  return (
    <div className="flex shrink-0 items-center gap-3 py-4 pr-3 pl-[18px] text-white" style={{ backgroundColor: brand.brandColor }}>
      <WorkspaceLogo size="large" name={brand.workspaceName} logoUrl={brand.logoUrl} brandColor={brand.brandColor} />
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="line-clamp-2 text-[14px] leading-snug font-semibold">{title}</p>
        {brand.awayUntil ? <AwayNotice opensAt={brand.awayUntil} /> : null}
      </div>
      {frame ? <HeaderButtons frame={frame} onBrand /> : null}
    </div>
  );
}
