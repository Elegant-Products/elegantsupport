import type { ReactNode } from "react";

/**
 * Property rows with dividers between them, inside a SidebarCard: a ticket's
 * Status, Priority, Agent and Tags, or a customer's details. Each row is a
 * Select or MultiSelect with variant="row", a PropertyRow, or a PropertyTextRow.
 */
export function PropertyList({ children }: { children: ReactNode }) {
  return <div className="flex flex-col divide-y divide-line">{children}</div>;
}

/** The muted name on the left of a property row. Select's row variant uses it too. */
export function PropertyLabel({ children }: { children: ReactNode }) {
  return <span className="min-w-16 shrink-0 text-[13px] text-muted">{children}</span>;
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

/** A read-only property row whose value is text, like a customer's company. */
export function PropertyTextRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <PropertyRow label={label}>
      <span className="min-w-0 text-right text-[13px] break-words text-ink">{value}</span>
    </PropertyRow>
  );
}
