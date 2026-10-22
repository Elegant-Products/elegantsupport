import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { WorkspaceLogo } from "../components/workspace-logo";
import { AwayNotice } from "./away-notice";

interface WidgetPanelProps {
  /** Closed, the panel stays in the page but hidden, so a chat or a half-written message is still there when it opens again. */
  open: boolean;
  brandColor: string;
  workspaceName: string;
  /** The workspace's logo; null shows its initials. */
  logoUrl: string | null;
  helpCentreName: string;
  welcome: string;
  /** When the team is outside business hours, when it opens again; null while it is open. */
  awayUntil: Date | null;
  onClose: () => void;
  children: ReactNode;
}

/**
 * The widget's open panel: the brand-coloured header with the workspace's
 * logo, the help centre's name, a welcome line and ×, over a body that scrolls.
 * The dashboard's preview and widget.js both show their steps inside it. It
 * shrinks to fit a short window.
 */
export function WidgetPanel({ open, brandColor, workspaceName, logoUrl, helpCentreName, welcome, awayUntil, onClose, children }: WidgetPanelProps) {
  const { t } = useTranslation("widget");
  const name = helpCentreName || workspaceName;
  return (
    <div
      role="dialog"
      aria-label={name}
      hidden={!open}
      className="flex h-[520px] min-h-0 w-[360px] max-w-full shrink flex-col overflow-hidden rounded-2xl border border-widget-line bg-widget-bg text-widget-text shadow-menu"
    >
      <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-6 text-white" style={{ backgroundColor: brandColor }}>
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex min-w-0 items-center gap-2.5 pb-1">
            <WorkspaceLogo name={workspaceName} logoUrl={logoUrl} brandColor={brandColor} />
            <p className="truncate text-xs font-medium opacity-85">{name}</p>
          </div>
          <p className="text-[15px] leading-snug font-semibold">{welcome}</p>
          {awayUntil ? <AwayNotice opensAt={awayUntil} /> : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("close")}
          className="flex size-7 shrink-0 items-center justify-center rounded-md hover:bg-white/15"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </div>
  );
}
