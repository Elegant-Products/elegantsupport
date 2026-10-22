import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Check, Copy } from "lucide-react";
import { Link } from "react-router";
import { copyText } from "../lib/clipboard";
import { Button } from "./button";
import { EmptyState, SkeletonRows } from "./states";
import { useToast } from "./toast";

/** The title row of a page: heading, one-line description, and the page's actions. */
export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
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

/** How long the button says "Copied" before it goes back to "Copy". */
const COPIED_LABEL_MS = 1600;

/** A read-only value with a Copy button: forwarding addresses, API keys, the MCP URL. */
export function CopyField({ value, label }: { value: string; label: string }) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);
  const valueId = useId();

  async function copy() {
    if (await copyText(value)) {
      setCopied(true);
      showToast(t("actions.copied"));
      setTimeout(() => setCopied(false), COPIED_LABEL_MS);
      return;
    }
    // Some browsers block clipboard access; selecting the text lets the user copy it themselves.
    const element = document.getElementById(valueId);
    if (element) {
      window.getSelection()?.selectAllChildren(element);
    }
  }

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

/** "← Customers": the link back to the list a detail page came from. */
export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="inline-flex w-fit items-center gap-1.5 text-[13px] font-medium text-brand-ink hover:underline">
      <ArrowLeft className="size-4" aria-hidden="true" />
      {children}
    </Link>
  );
}
