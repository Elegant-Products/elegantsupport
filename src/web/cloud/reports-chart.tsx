import { useTranslation } from "react-i18next";
import type { ReportSummary } from "../../shared/types";
import { formatNumber } from "../lib/format";

/** The reports page's bar chart: tickets created and resolved each day, drawn as SVG. */

const DAY_MS = 24 * 60 * 60 * 1000;

const CHART_WIDTH = 720;
const CHART_HEIGHT = 260;
const MARGIN = { left: 40, right: 8, top: 12, bottom: 28 };
const GRID_LINES = 4;
const MAX_BAR_WIDTH = 14;
/** A day's two bars fill this share of its slot; the rest is the gap between days. */
const BARS_SHARE_OF_DAY = 0.76;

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
export function DailyChart({ summary }: { summary: ReportSummary }) {
  const { t } = useTranslation("cloud");
  const dayCount = summary.dailyCreated.length;

  const step = tidyStep(Math.max(largest(summary.dailyCreated), largest(summary.dailyResolved)));
  const axisTop = step * GRID_LINES;
  const plotWidth = CHART_WIDTH - MARGIN.left - MARGIN.right;
  const plotHeight = CHART_HEIGHT - MARGIN.top - MARGIN.bottom;
  const baselineY = MARGIN.top + plotHeight;
  const groupWidth = plotWidth / dayCount;
  const barWidth = Math.min(MAX_BAR_WIDTH, (groupWidth * BARS_SHARE_OF_DAY) / 2);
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
