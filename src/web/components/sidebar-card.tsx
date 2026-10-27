import { useId, type ReactNode } from "react";

interface SidebarCardProps {
  title: string;
  /** A small icon before the title, sized size-4. */
  icon?: ReactNode;
  /** Sits at the end of the heading: a badge or a "⋯" menu. */
  action?: ReactNode;
  children: ReactNode;
}

/**
 * One card in a page's side column, like the ticket page's Overview,
 * Customer, Purchases and Other conversations. Every card shares the same
 * padding, radius and heading; rows inside are a PropertyList.
 */
export function SidebarCard({ title, icon, action, children }: SidebarCardProps) {
  const headingId = useId();
  return (
    <div role="group" aria-labelledby={headingId} className="flex flex-col rounded-panel border border-line bg-surface">
      <div className="flex min-h-11 items-center gap-2 px-3.5 py-2">
        {icon ? (
          <span className="flex shrink-0 text-muted" aria-hidden="true">
            {icon}
          </span>
        ) : null}
        <h3 id={headingId} className="min-w-0 flex-1 truncate text-[13px] font-semibold text-ink">
          {title}
        </h3>
        {action ? <div className="flex shrink-0 items-center">{action}</div> : null}
      </div>
      <div className="flex flex-col px-1 pb-1">{children}</div>
    </div>
  );
}

/** A line in a card's body that isn't a property row, like a calm empty state. It lines up with the rows. */
export function SidebarCardText({ children }: { children: ReactNode }) {
  return <p className="px-2.5 pt-0.5 pb-2.5 text-[13px] text-muted">{children}</p>;
}

/** A quiet note at the bottom of a card, like where its data came from. */
export function SidebarCardFootnote({ children }: { children: ReactNode }) {
  return <p className="px-2.5 pt-1 pb-2 text-xs text-muted">{children}</p>;
}

/** A small heading inside a card's body, over a group of rows, like a store's Licences or Recent orders. */
export function SidebarCardSubheading({ children }: { children: ReactNode }) {
  return <h4 className="px-2.5 pt-3 pb-1 text-xs font-medium text-muted">{children}</h4>;
}
