import type { ReactNode } from "react";

/**
 * A bordered card of property rows with dividers between them, like a
 * ticket's Status, Priority, Agent and Tags. Each row is a Select or
 * MultiSelect with variant="row", or a PropertyRow for anything else.
 */
export function PropertyList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col divide-y divide-line rounded-panel border border-line bg-surface p-1">
      {children}
    </div>
  );
}

/** The muted name on the left of a property row. Select's row variant uses it too. */
export function PropertyLabel({ children }: { children: ReactNode }) {
  return <span className="w-16 shrink-0 text-[13px] text-muted">{children}</span>;
}

/** A property row that isn't one dropdown, like tags with their remove buttons. Its value sits on the right and wraps. */
export function PropertyRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-10 items-center gap-3 px-2.5 py-1.5">
      <PropertyLabel>{label}</PropertyLabel>
      <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-1.5">{children}</div>
    </div>
  );
}
