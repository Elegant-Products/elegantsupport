import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle } from "lucide-react";
import { cx } from "../lib/cx";
import { Button } from "./button";

/**
 * Small spinner for buttons and one refreshing section. Never for whole pages: use Skeleton.
 * It appears only after 300 ms, so a quick answer shows no spinner at all.
 */
export function Spinner({ size = 16, className }: { size?: number; className?: string }) {
  const { t } = useTranslation();
  return (
    <span className="es-loading-delay inline-flex shrink-0" role="status" aria-label={t("states.loading")}>
      <svg className={cx("animate-spin", className)} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
        <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </svg>
    </span>
  );
}

/** A grey placeholder in the shape of the content that is loading. It appears only after 300 ms, then shimmers. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cx("rounded-md bg-sunken", className)}
      style={{
        backgroundImage: "linear-gradient(90deg, transparent, rgb(255 255 255 / 0.6), transparent)",
        backgroundSize: "200px 100%",
        backgroundRepeat: "no-repeat",
        // The same delayed reveal as .es-loading-delay, then the shimmer.
        animation: "es-reveal-after-delay 0s linear 300ms both, es-shimmer 1.4s ease-in-out infinite",
      }}
    />
  );
}

/** A few skeleton rows, for lists. */
export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-3 p-4" aria-busy="true">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex flex-col gap-2">
          <Skeleton className="h-3.5 w-2/3" />
          <Skeleton className="h-3 w-full" />
        </div>
      ))}
    </div>
  );
}

interface SectionErrorProps {
  /** What failed to load, e.g. "Tickets". */
  what: string;
  onRetry: () => void;
  retrying?: boolean;
  className?: string;
}

/** Shown in place of one section that failed. The rest of the page keeps working. */
export function SectionError({ what, onRetry, retrying = false, className }: SectionErrorProps) {
  const { t } = useTranslation();
  return (
    <div role="alert" className={cx("flex flex-col items-start gap-3 rounded-panel border border-line bg-surface p-4", className)}>
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
        <div className="flex flex-col gap-0.5">
          <p className="font-medium text-ink">{t("states.loadFailed", { what })}</p>
          <p className="text-muted">{t("states.loadFailedHint")}</p>
        </div>
      </div>
      <Button size="small" onClick={onRetry} loading={retrying}>
        {t("actions.retry")}
      </Button>
    </div>
  );
}

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  body: string;
  action?: ReactNode;
  className?: string;
}

/** Says why a section is empty and what to do next. */
export function EmptyState({ icon, title, body, action, className }: EmptyStateProps) {
  return (
    <div className={cx("flex flex-col items-center gap-3 px-6 py-12 text-center", className)}>
      {icon ? <div className="flex size-11 items-center justify-center rounded-full bg-brand-50 text-brand-ink">{icon}</div> : null}
      <div className="flex max-w-sm flex-col gap-1">
        <p className="text-[15px] font-semibold text-ink">{title}</p>
        <p className="text-muted">{body}</p>
      </div>
      {action}
    </div>
  );
}

type InlineTone = "error" | "success" | "info";

const inlineToneClasses: Record<InlineTone, string> = {
  error: "text-danger",
  success: "text-success",
  info: "text-info",
};

/** Inline message under a control: an error, a quiet success, or a neutral note. */
export function InlineMessage({ tone, children }: { tone: InlineTone; children: ReactNode }) {
  const role = tone === "error" ? "alert" : "status";
  return (
    <p role={role} className={cx("text-[13px]", inlineToneClasses[tone])}>
      {children}
    </p>
  );
}
