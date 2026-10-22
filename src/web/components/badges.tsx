import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import type { TagColor, TicketPriority, TicketStatus } from "../../shared/types";
import { cx } from "../lib/cx";
import { initials } from "../lib/format";
import { phoneTapSquare } from "./tap-area";

export type BadgeTone = "neutral" | "brand" | "success" | "warn" | "danger" | "info";

const toneClasses: Record<BadgeTone, string> = {
  neutral: "bg-sunken text-text",
  brand: "bg-brand-50 text-brand-ink",
  success: "bg-success-bg text-success",
  warn: "bg-warn-bg text-warn",
  danger: "bg-danger-bg text-danger",
  info: "bg-info-bg text-info",
};

/** A short state label: "Active", "Draft", "Past due". */
export function Badge({ tone = "neutral", children, className }: { tone?: BadgeTone; children: ReactNode; className?: string }) {
  return (
    <span className={cx("inline-flex h-5 items-center gap-1 rounded-full px-2 text-xs font-medium whitespace-nowrap", toneClasses[tone], className)}>
      {children}
    </span>
  );
}

const statusTone: Record<TicketStatus, BadgeTone> = { open: "brand", pending: "warn", closed: "neutral" };

export function StatusBadge({ status }: { status: TicketStatus }) {
  const { t } = useTranslation();
  return <Badge tone={statusTone[status]}>{t(`status.${status}`)}</Badge>;
}

const priorityTone: Record<TicketPriority, BadgeTone> = { low: "neutral", normal: "neutral", high: "warn", urgent: "danger" };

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

/** A ticket tag. Pass onRemove to show a remove button. */
export function TagChip({ name, color, onRemove, removeLabel }: { name: string; color: TagColor; onRemove?: () => void; removeLabel?: string }) {
  return (
    <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-line bg-surface pr-1 pl-2 text-xs font-medium text-text">
      <TagDot color={color} />
      {name}
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={removeLabel}
          className={cx("relative flex size-4 items-center justify-center rounded-full text-muted hover:bg-sunken hover:text-ink", phoneTapSquare)}
        >
          <X className="size-3" aria-hidden="true" />
        </button>
      ) : (
        <span className="w-1" />
      )}
    </span>
  );
}

/** A tag's colour as a small dot, for chips, menus and the sidebar. */
export function TagDot({ color }: { color: TagColor }) {
  return <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: tagColorValue(color) }} aria-hidden="true" />;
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

interface AvatarProps {
  name: string;
  size?: number;
  ai?: boolean;
  /** The person's photo. Without one, or while it can't load, their initials show. */
  photoUrl?: string | null;
  /** A rounded square instead of a circle, for a large preview of the photo, like the one on the profile page. */
  square?: boolean;
  /**
   * True when no visible name sits beside the avatar. Screen readers then hear
   * the name. Otherwise the initials are hidden from them, so "SM Sara Malik"
   * is read as just "Sara Malik".
   */
  standalone?: boolean;
}

/** The person's photo, or their initials in a coloured circle. The AI teammate gets its own mark. */
export function Avatar({ name, size = 28, ai = false, photoUrl = null, square = false, standalone = false }: AvatarProps) {
  // The address that failed to load, so a new photo gets its own try.
  const [failedPhotoUrl, setFailedPhotoUrl] = useState<string | null>(null);
  const style = { width: size, height: size, fontSize: Math.round(size * 0.4) };
  const accessibility = avatarAccessibility(name, standalone);
  const shape = square ? "rounded-xl" : "rounded-full";
  if (photoUrl && photoUrl !== failedPhotoUrl) {
    return (
      <img
        src={photoUrl}
        alt={standalone ? name : ""}
        onError={() => setFailedPhotoUrl(photoUrl)}
        className={cx("shrink-0 bg-sunken object-cover", shape)}
        style={{ width: size, height: size }}
      />
    );
  }
  if (ai) {
    return (
      <span className="inline-flex shrink-0 items-center justify-center rounded-full bg-deep font-semibold text-white" style={style} {...accessibility}>
        AI
      </span>
    );
  }
  return (
    <span className={cx("inline-flex shrink-0 items-center justify-center font-semibold text-white", shape, colorFor(name))} style={style} {...accessibility}>
      {initials(name)}
    </span>
  );
}

/** A standalone avatar is an image named after the person; one beside their name is hidden from screen readers. */
function avatarAccessibility(name: string, standalone: boolean) {
  if (standalone) {
    return { role: "img", "aria-label": name };
  }
  return { "aria-hidden": true };
}
