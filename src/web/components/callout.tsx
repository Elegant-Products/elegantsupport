import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { cx } from "../lib/cx";

type CalloutTone = "info" | "warn" | "success";

const toneClasses: Record<CalloutTone, string> = {
  info: "bg-info-bg",
  warn: "bg-warn-bg",
  success: "bg-success-bg",
};

const iconClasses: Record<CalloutTone, string> = {
  info: "text-info",
  warn: "text-warn",
  success: "text-success",
};

const defaultIcons: Record<CalloutTone, ReactNode> = {
  info: <Info className="size-4" aria-hidden="true" />,
  warn: <AlertTriangle className="size-4" aria-hidden="true" />,
  success: <CheckCircle2 className="size-4" aria-hidden="true" />,
};

interface CalloutProps {
  tone: CalloutTone;
  /** Replaces the icon that comes with the tone. */
  icon?: ReactNode;
  title?: string;
  children: ReactNode;
  className?: string;
}

/**
 * A notice that is not an error: a warning to read, a note about the demo, a
 * success worth keeping on screen. Errors use InlineMessage or SectionError.
 */
export function Callout({ tone, icon, title, children, className }: CalloutProps) {
  const role = tone === "warn" ? "alert" : "status";
  return (
    <div role={role} className={cx("flex items-start gap-2.5 rounded-control p-3", toneClasses[tone], className)}>
      <span className={cx("mt-0.5 shrink-0", iconClasses[tone])}>{icon ?? defaultIcons[tone]}</span>
      <div className="flex min-w-0 flex-col gap-0.5">
        {title ? <p className="font-medium text-ink">{title}</p> : null}
        <div className="text-text">{children}</div>
      </div>
    </div>
  );
}
