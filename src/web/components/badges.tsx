import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import type { TagColor, TicketPriority, TicketStatus } from "../../shared/types";
import { cx } from "../lib/cx";
import { initials } from "../lib/format";

type Tone = "neutral" | "brand" | "success" | "warn" | "danger" | "info";

const toneClasses: Record<Tone, string> = {
  neutral: "bg-sunken text-text",
  brand: "bg-brand-50 text-brand-ink",
  success: "bg-success-bg text-success",
  warn: "bg-warn-bg text-warn",
  danger: "bg-danger-bg text-danger",
  info: "bg-info-bg text-info",
};

/** A short state label: "Active", "Draft", "Past due". */
export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cx("inline-flex h-5 items-center gap-1 rounded-full px-2 text-xs font-medium whitespace-nowrap", toneClasses[tone], className)}>
      {children}
    </span>
  );
}

const statusTone: Record<TicketStatus, Tone> = { open: "brand", pending: "warn", closed: "neutral" };

export function StatusBadge({ status }: { status: TicketStatus }) {
  const { t } = useTranslation();
  return <Badge tone={statusTone[status]}>{t(`status.${status}`)}</Badge>;
}

const priorityTone: Record<TicketPriority, Tone> = { low: "neutral", normal: "neutral", high: "warn", urgent: "danger" };

export function PriorityBadge({ priority }: { priority: TicketPriority }) {
  const { t } = useTranslation();
  if (priority === "normal") {
    return null;
  }
  return <Badge tone={priorityTone[priority]}>{t(`priority.${priority}`)}</Badge>;
}

/** Tag colours come from the fixed palette, so they don't change with an agent's theme or dark mode. */
const tagColorTokens: Record<TagColor, string> = {
  claret: "var(--es-claret)",
  amber: "var(--es-amber)",
  green: "var(--es-green)",
  blue: "var(--es-ocean)",
  slate: "var(--es-graphite)",
  violet: "var(--es-plum)",
};

const tagDot: Record<TagColor, string> = {
  claret: "bg-[var(--es-claret)]",
  amber: "bg-[var(--es-amber)]",
  green: "bg-[var(--es-green)]",
  blue: "bg-[var(--es-ocean)]",
  slate: "bg-[var(--es-graphite)]",
  violet: "bg-[var(--es-plum)]",
};

/** A ticket tag. Pass onRemove to show a remove button. */
export function TagChip({ name, color, onRemove, removeLabel }: { name: string; color: TagColor; onRemove?: () => void; removeLabel?: string }) {
  return (
    <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-line bg-surface pr-1 pl-2 text-xs font-medium text-text">
      <span className={cx("size-2 rounded-full", tagDot[color])} aria-hidden="true" />
      {name}
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={removeLabel}
          className="flex size-4 items-center justify-center rounded-full text-muted hover:bg-sunken hover:text-ink"
        >
          <X className="size-3" aria-hidden="true" />
        </button>
      ) : (
        <span className="w-1" />
      )}
    </span>
  );
}

export function tagDotClass(color: TagColor): string {
  return tagDot[color];
}

/** The tag's colour as a CSS value, for swatches. */
export function tagColorValue(color: TagColor): string {
  return tagColorTokens[color];
}

/** Fixed palette colours, so a person keeps the same avatar colour in every theme. */
const avatarColors = [
  "bg-[var(--es-claret)]",
  "bg-[var(--es-ocean)]",
  "bg-[var(--es-green)]",
  "bg-[var(--es-amber)]",
  "bg-[var(--es-plum)]",
  "bg-[var(--es-graphite)]",
];

function colorFor(name: string): string {
  let hash = 0;
  for (const char of name) {
    hash = (hash * 31 + char.charCodeAt(0)) % 997;
  }
  return avatarColors[hash % avatarColors.length];
}

/** Initials in a coloured circle. The AI teammate gets its own mark. */
export function Avatar({ name, size = 28, ai = false }: { name: string; size?: number; ai?: boolean }) {
  const fontSize = Math.round(size * 0.4);
  if (ai) {
    return (
      <span
        className="inline-flex shrink-0 items-center justify-center rounded-full bg-deep font-semibold text-white"
        style={{ width: size, height: size, fontSize }}
        aria-hidden="true"
      >
        AI
      </span>
    );
  }
  return (
    <span
      className={cx("inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white", colorFor(name))}
      style={{ width: size, height: size, fontSize }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}
