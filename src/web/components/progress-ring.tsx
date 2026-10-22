import { cx } from "../lib/cx";

interface ProgressRingProps {
  done: number;
  total: number;
  /** Width and height in pixels. */
  size?: number;
  /** On the dark sidebar the ring takes the sidebar's text colour. */
  onSidebar?: boolean;
  /** Read out by screen readers, e.g. "3 of 6 steps done". Leave it out when text beside the ring already says it. */
  label?: string;
}

const STROKE_WIDTH = 3;

function trackClass(onSidebar: boolean): string {
  if (onSidebar) {
    return "stroke-side-active";
  }
  return "stroke-line";
}

function progressClass(onSidebar: boolean, complete: boolean): string {
  if (onSidebar) {
    return "stroke-side-text";
  }
  if (complete) {
    return "stroke-success";
  }
  return "stroke-brand-500";
}

/** How much of a few steps is done, as a ring that fills clockwise from the top: setup progress. */
export function ProgressRing({ done, total, size = 20, onSidebar = false, label }: ProgressRingProps) {
  const radius = (size - STROKE_WIDTH) / 2;
  const circumference = 2 * Math.PI * radius;
  let fraction = 0;
  if (total > 0) {
    fraction = Math.min(done / total, 1);
  }
  const gap = circumference * (1 - fraction);
  const centre = size / 2;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="shrink-0 -rotate-90"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <circle cx={centre} cy={centre} r={radius} fill="none" strokeWidth={STROKE_WIDTH} className={trackClass(onSidebar)} />
      {/* Nothing done draws no arc: a round cap on an empty arc would still leave a dot. */}
      {fraction > 0 ? (
        <circle
          cx={centre}
          cy={centre}
          r={radius}
          fill="none"
          strokeWidth={STROKE_WIDTH}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={gap}
          className={cx("transition-[stroke-dashoffset] duration-500", progressClass(onSidebar, fraction === 1))}
        />
      ) : null}
    </svg>
  );
}
