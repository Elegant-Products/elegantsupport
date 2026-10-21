import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import type { ImportJob, ImportSource } from "../../shared/types";
import { Badge } from "../components/badges";
import { Button } from "../components/button";
import { InlineMessage } from "../components/states";
import { formatNumber, relativeTime } from "../lib/format";
import { findSource } from "./import-sources";

/** One import in the history: progress while it runs, totals when it finished, the error and Retry when it failed. */
export function JobRow({ job, onRetry }: { job: ImportJob; onRetry: (sourceId: ImportSource) => void }) {
  if (job.status === "running") {
    return <RunningJob job={job} />;
  }
  if (job.status === "failed") {
    return <FailedJob job={job} onRetry={onRetry} />;
  }
  return <CompletedJob job={job} />;
}

function JobHeading({ job, badge }: { job: ImportJob; badge: ReactNode }) {
  const { t } = useTranslation("cloud");
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-col">
        <p className="font-medium text-ink">{t("import.jobs.heading", { name: findSource(job.source).name })}</p>
        <p className="text-[13px] text-muted">{t("import.jobs.started", { when: relativeTime(job.startedAt, t) })}</p>
      </div>
      {badge}
    </div>
  );
}

function RunningJob({ job }: { job: ImportJob }) {
  const { t } = useTranslation("cloud");
  const percent = percentDone(job);

  return (
    <div className="flex flex-col gap-3">
      <JobHeading job={job} badge={<Badge tone="info">{t("import.jobs.statuses.running")}</Badge>} />
      <ProgressBar percent={percent} label={t("import.jobs.progressLabel", { name: findSource(job.source).name })} />
      <div className="flex flex-col gap-0.5 text-[13px]">
        <p className="text-ink">
          {t("import.jobs.ticketsOfTotal", { imported: formatNumber(job.ticketsImported), total: formatNumber(job.ticketsTotal), percent })}
        </p>
        <p className="text-muted">{othersLine(job, t)}</p>
      </div>
    </div>
  );
}

function CompletedJob({ job }: { job: ImportJob }) {
  const { t } = useTranslation("cloud");
  return (
    <div className="flex flex-col gap-1.5">
      <JobHeading job={job} badge={<Badge tone="success">{t("import.jobs.statuses.completed")}</Badge>} />
      <p className="text-[13px] text-text">{completedLine(job, t)}</p>
    </div>
  );
}

function FailedJob({ job, onRetry }: { job: ImportJob; onRetry: (sourceId: ImportSource) => void }) {
  const { t } = useTranslation("cloud");
  const errorText = job.error ?? t("import.jobs.failedFallback", { name: findSource(job.source).name });
  return (
    <div className="flex flex-col gap-2">
      <JobHeading job={job} badge={<Badge tone="danger">{t("import.jobs.statuses.failed")}</Badge>} />
      <InlineMessage tone="error">{errorText}</InlineMessage>
      <div>
        <Button size="small" onClick={() => onRetry(job.source)}>
          {t("import.jobs.retry")}
        </Button>
      </div>
    </div>
  );
}

function percentDone(job: ImportJob): number {
  if (job.ticketsTotal === 0) {
    return 0;
  }
  return Math.round((job.ticketsImported / job.ticketsTotal) * 100);
}

function othersLine(job: ImportJob, t: TFunction): string {
  const customers = t("cloud:import.counts.customers", { count: job.customersImported, value: formatNumber(job.customersImported) });
  const articles = t("cloud:import.counts.articles", { count: job.articlesImported, value: formatNumber(job.articlesImported) });
  return `${customers} · ${articles}`;
}

function completedLine(job: ImportJob, t: TFunction): string {
  const tickets = t("cloud:import.counts.tickets", { count: job.ticketsImported, value: formatNumber(job.ticketsImported) });
  return `${tickets} · ${othersLine(job, t)}`;
}

/** A bar for a long operation. It reports its value to screen readers. */
function ProgressBar({ percent, label }: { percent: number; label: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className="h-2 w-full overflow-hidden rounded-full bg-sunken"
    >
      <div className="h-full rounded-full bg-brand-500 transition-[width] duration-500" style={{ width: `${percent}%` }} />
    </div>
  );
}
