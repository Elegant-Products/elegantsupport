import { useState } from "react";
import { Link } from "react-router";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { BarChart3 } from "lucide-react";
import type { ReportSummary } from "../../shared/types";
import { Segmented } from "../components/toggles";
import { PageFrame, PageHeader, Panel } from "../components/layout";
import { EmptyState, SectionError, Skeleton } from "../components/states";
import { phoneTapHeight } from "../components/tap-area";
import { cx } from "../lib/cx";
import { formatDuration, formatNumber } from "../lib/format";
import type { ReportRange } from "./api";
import { DailyChart } from "./reports-chart";
import { useBilling, useReportSummary } from "./queries";

/** The reports page: pick a time range, read the numbers, see the daily chart. */
export function ReportsPage() {
  const { t } = useTranslation("cloud");
  const [rangeDays, setRangeDays] = useState<ReportRange>(30);

  const rangeOptions = [
    { value: "7", label: t("reports.range.days7") },
    { value: "30", label: t("reports.range.days30") },
    { value: "90", label: t("reports.range.days90") },
  ];

  return (
    <PageFrame>
      <PageHeader
        title={t("reports.title")}
        description={t("reports.description")}
        actions={
          <Segmented label={t("reports.range.label")} value={String(rangeDays)} options={rangeOptions} onChange={(value) => setRangeDays(readRange(value))} />
        }
      />
      <ReportBody rangeDays={rangeDays} />
    </PageFrame>
  );
}

function readRange(value: string): ReportRange {
  if (value === "7") {
    return 7;
  }
  if (value === "90") {
    return 90;
  }
  return 30;
}

function ReportBody({ rangeDays }: { rangeDays: ReportRange }) {
  const { t } = useTranslation("cloud");
  const report = useReportSummary(rangeDays);

  if (report.isPending) {
    return <ReportSkeleton />;
  }
  if (report.isError) {
    return <SectionError what={t("reports.title")} onRetry={() => void report.refetch()} retrying={report.isFetching} />;
  }

  const summary = report.data;
  if (summary.ticketsCreated === 0 && summary.ticketsResolved === 0) {
    return <NoTicketsYet />;
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-4 @2xl:grid-cols-3">
        <StatTile label={t("reports.tiles.created")} value={formatNumber(summary.ticketsCreated)} />
        <StatTile label={t("reports.tiles.resolved")} value={formatNumber(summary.ticketsResolved)} />
        <StatTile label={t("reports.tiles.firstResponse")} value={formatDuration(summary.medianFirstResponseMinutes, t)} />
      </div>
      <Panel title={t("reports.chart.title")} description={t("reports.chart.description", { days: summary.rangeDays })}>
        <DailyChart summary={summary} />
      </Panel>
      <AdvancedTiles summary={summary} />
    </>
  );
}

function ReportSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <TileRowSkeleton />
      <Skeleton className="h-80" />
    </div>
  );
}

/** Three grey tiles in place of a row of numbers. */
function TileRowSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 @2xl:grid-cols-3" aria-busy="true">
      <Skeleton className="h-20" />
      <Skeleton className="h-20" />
      <Skeleton className="h-20" />
    </div>
  );
}

function NoTicketsYet() {
  const { t } = useTranslation("cloud");
  return (
    <Panel>
      <EmptyState
        icon={<BarChart3 className="size-5" />}
        title={t("reports.empty.title")}
        body={t("reports.empty.body")}
        action={
          <Link to="/settings/mailboxes" className="text-[13px] font-medium text-brand-ink hover:underline">
            {t("reports.empty.action")}
          </Link>
        }
      />
    </Panel>
  );
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-panel border border-line bg-surface p-4">
      <p className="text-[13px] text-muted">{label}</p>
      <p className="text-2xl font-semibold tracking-tight text-ink tabular-nums">{value}</p>
    </div>
  );
}

function formatPercent(value: number): string {
  return new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 0 }).format(value / 100);
}

// ---------- Advanced reports (paid add-on) ----------

/** "93%", or "No ratings yet" when nobody rated a conversation in the range. */
function csatValue(csatPercent: number | null, t: TFunction): string {
  if (csatPercent === null) {
    return t("reports.tiles.csatNone");
  }
  return formatPercent(csatPercent);
}

/** CSAT, SLA breaches and AI resolution rate. They show only when the add-on is active. */
function AdvancedTiles({ summary }: { summary: ReportSummary }) {
  const { t } = useTranslation("cloud");
  const billing = useBilling();

  if (billing.isPending) {
    return <TileRowSkeleton />;
  }
  if (billing.isError) {
    return <SectionError what={t("reports.advanced.title")} onRetry={() => void billing.refetch()} retrying={billing.isFetching} />;
  }

  const advancedReports = billing.data.addOns.find((addOn) => addOn.id === "advanced_reports");
  if (!advancedReports?.active) {
    return <AdvancedReportsNote />;
  }

  return (
    <div className="grid grid-cols-1 gap-4 @2xl:grid-cols-3">
      <StatTile label={t("reports.tiles.csat")} value={csatValue(summary.csatPercent, t)} />
      <StatTile label={t("reports.tiles.slaBreaches")} value={formatNumber(summary.slaBreaches)} />
      <StatTile label={t("reports.tiles.aiResolution")} value={formatPercent(summary.aiResolutionRate)} />
    </div>
  );
}

function AdvancedReportsNote() {
  const { t } = useTranslation("cloud");
  return (
    <Panel title={t("reports.advanced.title")}>
      <p className="max-w-2xl text-text">{t("reports.advanced.note")}</p>
      <Link to="/settings/billing" className={cx("relative self-start text-[13px] font-medium text-brand-ink hover:underline", phoneTapHeight)}>
        {t("reports.advanced.link")}
      </Link>
    </Panel>
  );
}
