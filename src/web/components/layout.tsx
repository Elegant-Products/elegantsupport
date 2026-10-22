import { useId, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Check, Copy } from "lucide-react";
import { cx } from "../lib/cx";
import { Button } from "./button";
import { useCopy } from "./copy";
import { EmptyState, SkeletonRows } from "./states";

/** How wide a page's content may grow. Forms are narrow; wide pages hold a side menu or a large preview. */
type PageWidth = "narrow" | "standard" | "wide";

const pageWidthClass: Record<PageWidth, string> = {
  narrow: "max-w-3xl",
  standard: "max-w-5xl",
  wide: "max-w-6xl",
};

/**
 * The frame every page sits in: centred at its width, with the page padding
 * (16px at the screen edge on phones) and the gap between the page's blocks.
 * It is a size container, so a page's grids follow the room the page has
 * (`@xl:`, `@3xl:`…), whatever the window and the sidebar take.
 */
export function PageFrame({ width = "standard", children }: { width?: PageWidth; children: ReactNode }) {
  return <div className={cx("@container mx-auto flex flex-col gap-6 px-6 py-6 max-md:px-4", pageWidthClass[width])}>{children}</div>;
}

/** The title row of a page: heading, one-line description, and the page's actions. The title may be a control, like a section switcher. */
export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {description ? <p className="max-w-2xl text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** A plain bordered white block, for a table, a list or a state that needs no heading. */
export function Card({ children }: { children: ReactNode }) {
  return <div className="rounded-panel border border-line bg-surface">{children}</div>;
}

/** A card of skeleton rows, shown while a list or table loads. */
export function LoadingCard({ rows = 3 }: { rows?: number }) {
  return (
    <Card>
      <SkeletonRows rows={rows} />
    </Card>
  );
}

/** A card that says why a list is empty and what to do next. */
export function EmptyCard({ icon, title, body, action, className }: { icon: ReactNode; title: string; body: string; action?: ReactNode; className?: string }) {
  return (
    <Card>
      <EmptyState icon={icon} title={title} body={body} action={action} className={className} />
    </Card>
  );
}

/** Rows of a list inside a bordered card, divided by lines. Each child is an <li>. */
export function RowList({ children }: { children: ReactNode }) {
  return (
    <Card>
      <ul className="divide-y divide-line">{children}</ul>
    </Card>
  );
}

/** A bordered white block that groups one topic on a page. */
export function Panel({ title, description, actions, children }: { title?: string; description?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col rounded-panel border border-line bg-surface">
      {title ? (
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
          {/* Grows beside the actions; wraps above them only when narrower than 14rem. */}
          <div className="flex min-w-0 flex-[1_1_14rem] flex-col gap-0.5">
            <h2 className="text-[15px] font-semibold">{title}</h2>
            {description ? <p className="text-[13px] text-muted">{description}</p> : null}
          </div>
          {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      <div className="flex flex-col gap-4 p-5">{children}</div>
    </section>
  );
}

/** A read-only value with a Copy button: forwarding addresses, API keys, the MCP URL. */
export function CopyField({ value, label }: { value: string; label: string }) {
  const { t } = useTranslation();
  const valueId = useId();
  const { copied, copy } = useCopy(value, valueId);

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[13px] font-medium text-ink">{label}</span>
      <div className="flex min-w-0 items-center gap-2">
        <code
          id={valueId}
          className="flex h-control min-w-0 flex-1 items-center overflow-x-auto rounded-control border border-line bg-sunken px-3 font-mono text-[13px] whitespace-nowrap text-ink"
        >
          {value}
        </code>
        <Button onClick={copy} icon={copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}>
          {copied ? t("actions.copied") : t("actions.copy")}
        </Button>
      </div>
    </div>
  );
}

/** Label/value rows: customer details, billing summary. */
export function DetailList({ items }: { items: Array<{ label: string; value: ReactNode }> }) {
  return (
    <dl className="grid grid-cols-[minmax(96px,auto)_1fr] gap-x-4 gap-y-2">
      {items.map((item) => (
        <div key={item.label} className="contents">
          <dt className="text-[13px] text-muted">{item.label}</dt>
          <dd className="min-w-0 text-[13px] break-words text-ink">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
