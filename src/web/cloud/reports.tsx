import { useState } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { BarChart3 } from "lucide-react";
import type { ReportSummary } from "../../shared/types";
import { Segmented } from "../components/toggles";
import { PageHeader, Panel } from "../components/layout";
import { EmptyState, SectionError, Skeleton } from "../components/states";
import { formatNumber } from "../lib/format";
import type { ReportRange } from "./api";
import { useBilling, useReportSummary } from "./queries";

const DAY_MS = 24 * 60 * 60 * 1000;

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
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-6 py-6 max-md:px-4">
      <PageHeader
        title={t("reports.title")}
        description={t("reports.description")}
        actions={
          <Segmented label={t("reports.range.label")} value={String(rangeDays)} options={rangeOptions} onChange={(value) => setRangeDays(readRange(value))} />
        }
      />
      <ReportBody rangeDays={rangeDays} />
    </div>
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
      <div className="grid grid-cols-3 gap-4 max-md:grid-cols-1">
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
      <div className="grid grid-cols-3 gap-4 max-md:grid-cols-1">
        <Skeleton className="h-20" />
        <Skeleton className="h-20" />
        <Skeleton className="h-20" />
      </div>
      <Skeleton className="h-80" />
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

function formatDuration(minutes: number, t: TFunction): string {
  if (minutes < 60) {
    return t("cloud:reports.duration.minutes", { count: minutes });
  }
  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  if (restMinutes === 0) {
    return t("cloud:reports.duration.hours", { count: hours });
  }
  return t("cloud:reports.duration.hoursAndMinutes", { hours, minutes: restMinutes });
}

function formatPercent(value: number): string {
  return new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 0 }).format(value / 100);
}

// ---------- Advanced reports (paid add-on) ----------

/** CSAT, SLA breaches and AI resolution rate. They show only when the add-on is active. */
function AdvancedTiles({ summary }: { summary: ReportSummary }) {
  const { t } = useTranslation("cloud");
  const billing = useBilling();

  if (billing.isPending) {
    return (
      <div className="grid grid-cols-3 gap-4 max-md:grid-cols-1" aria-busy="true">
        <Skeleton className="h-20" />
        <Skeleton className="h-20" />
        <Skeleton className="h-20" />
      </div>
    );
  }
  if (billing.isError) {
    return <SectionError what={t("reports.advanced.title")} onRetry={() => void billing.refetch()} retrying={billing.isFetching} />;
  }

  const advancedReports = billing.data.addOns.find((addOn) => addOn.id === "advanced_reports");
  if (!advancedReports?.active) {
    return <AdvancedReportsNote />;
  }

  return (
    <div className="grid grid-cols-3 gap-4 max-md:grid-cols-1">
      <StatTile label={t("reports.tiles.csat")} value={formatPercent(summary.csatPercent)} />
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
      <Link to="/settings/billing" className="text-[13px] font-medium text-brand-ink hover:underline">
        {t("reports.advanced.link")}
      </Link>
    </Panel>
  );
}

// ---------- Daily chart ----------

const CHART_WIDTH = 720;
const CHART_HEIGHT = 260;
const MARGIN = { left: 40, right: 8, top: 12, bottom: 28 };
const GRID_LINES = 4;
const MAX_BAR_WIDTH = 14;

const CREATED_COLOUR = "var(--es-brand-500)";
const RESOLVED_COLOUR = "var(--es-slate)";

/** Rounds the gap between grid lines up to a tidy whole number. */
function tidyStep(maxValue: number): number {
  const rawStep = Math.max(1, Math.ceil(maxValue / GRID_LINES));
  let unit = 1;
  if (rawStep >= 100) {
    unit = 50;
  } else if (rawStep >= 50) {
    unit = 10;
  } else if (rawStep >= 10) {
    unit = 5;
  }
  return Math.ceil(rawStep / unit) * unit;
}

function largest(values: number[]): number {
  let max = 0;
  for (const value of values) {
    if (value > max) {
      max = value;
    }
  }
  return max;
}

/** How many days apart the date labels sit, so they never crowd each other. */
function labelSpacing(dayCount: number): number {
  if (dayCount <= 7) {
    return 1;
  }
  if (dayCount <= 30) {
    return 5;
  }
  return 15;
}

function dayLabel(daysBeforeToday: number): string {
  const date = new Date(Date.now() - daysBeforeToday * DAY_MS);
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(date);
}

/** Bars for tickets created and resolved each day, drawn to scale. */
function DailyChart({ summary }: { summary: ReportSummary }) {
  const { t } = useTranslation("cloud");
  const dayCount = summary.dailyCreated.length;

  const step = tidyStep(Math.max(largest(summary.dailyCreated), largest(summary.dailyResolved)));
  const axisTop = step * GRID_LINES;
  const plotWidth = CHART_WIDTH - MARGIN.left - MARGIN.right;
  const plotHeight = CHART_HEIGHT - MARGIN.top - MARGIN.bottom;
  const baselineY = MARGIN.top + plotHeight;
  const groupWidth = plotWidth / dayCount;
  const barWidth = Math.min(MAX_BAR_WIDTH, (groupWidth * 0.76) / 2);
  const spacing = labelSpacing(dayCount);

  function barHeight(value: number): number {
    return (value / axisTop) * plotHeight;
  }

  const gridLines = [];
  for (let line = 0; line <= GRID_LINES; line += 1) {
    const value = line * step;
    const y = baselineY - barHeight(value);
    gridLines.push(
      <g key={line}>
        <line x1={MARGIN.left} x2={CHART_WIDTH - MARGIN.right} y1={y} y2={y} stroke={line === 0 ? "var(--es-line-strong)" : "var(--es-line)"} strokeWidth={1} />
        <text x={MARGIN.left - 8} y={y + 4} textAnchor="end" fontSize={11} fill="var(--es-muted)">
          {formatNumber(value)}
        </text>
      </g>,
    );
  }

  const days = [];
  for (let index = 0; index < dayCount; index += 1) {
    const created = summary.dailyCreated[index];
    const resolved = summary.dailyResolved[index];
    const daysBeforeToday = dayCount - 1 - index;
    const groupX = MARGIN.left + index * groupWidth;
    const pairStartX = groupX + (groupWidth - barWidth * 2) / 2;
    const showLabel = daysBeforeToday % spacing === 0;

    days.push(
      <g key={index}>
        <title>{t("reports.chart.dayTitle", { date: dayLabel(daysBeforeToday), created, resolved })}</title>
        <rect x={pairStartX} y={baselineY - barHeight(created)} width={barWidth} height={barHeight(created)} fill={CREATED_COLOUR} rx={1} />
        <rect x={pairStartX + barWidth} y={baselineY - barHeight(resolved)} width={barWidth} height={barHeight(resolved)} fill={RESOLVED_COLOUR} rx={1} />
        {showLabel ? (
          <text x={groupX + groupWidth / 2} y={baselineY + 18} textAnchor="middle" fontSize={11} fill="var(--es-muted)">
            {dayLabel(daysBeforeToday)}
          </text>
        ) : null}
      </g>,
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <svg
        viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
        role="img"
        aria-label={t("reports.chart.label", { days: summary.rangeDays, created: summary.ticketsCreated, resolved: summary.ticketsResolved })}
        className="h-auto w-full"
      >
        {gridLines}
        {days}
      </svg>
      <ChartLegend />
    </div>
  );
}

function ChartLegend() {
  const { t } = useTranslation("cloud");
  return (
    <ul className="flex items-center gap-4 text-[13px] text-text">
      <li className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-sm bg-brand-500" aria-hidden="true" />
        {t("reports.chart.created")}
      </li>
      <li className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-sm bg-slate" aria-hidden="true" />
        {t("reports.chart.resolved")}
      </li>
    </ul>
  );
}
