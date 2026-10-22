import type { ReactNode } from "react";
import { Link } from "react-router";
import { cx } from "../lib/cx";

/**
 * Tables. Every table in the app is built from these pieces:
 *
 *   <Table caption="Customers">
 *     <TableHeader><Th>Name</Th><Th align="right">Tickets</Th></TableHeader>
 *     <TableBody>
 *       <TableRow linked><Td><RowLink to="/people/customers/1">Ava</RowLink></Td><Td align="right">4</Td></TableRow>
 *     </TableBody>
 *   </Table>
 */

interface TableProps {
  /** Describes the table to screen readers. */
  caption: string;
  /** Dims the table while fresh results load, so the old rows stay visible. */
  busy?: boolean;
  children: ReactNode;
}

/** A table inside a bordered card, scrolling sideways on narrow screens. */
export function Table({ caption, busy = false, children }: TableProps) {
  return (
    <div className={cx("overflow-x-auto rounded-panel border border-line bg-surface transition-opacity", busy && "opacity-60")} aria-busy={busy || undefined}>
      <table className="w-full min-w-[640px] border-collapse text-left text-[13px]">
        <caption className="sr-only">{caption}</caption>
        {children}
      </table>
    </div>
  );
}

export function TableHeader({ children }: { children: ReactNode }) {
  return (
    <thead>
      <tr>{children}</tr>
    </thead>
  );
}

export function TableBody({ children }: { children: ReactNode }) {
  return <tbody>{children}</tbody>;
}

type Align = "left" | "right";

const alignClasses: Record<Align, string> = { left: "text-left", right: "text-right" };

/** A column heading. For a column with only buttons, put a screen-reader-only label inside. */
export function Th({ align = "left", children }: { align?: Align; children: ReactNode }) {
  return (
    <th scope="col" className={cx("bg-sunken px-4 py-2.5 text-xs font-medium text-muted", alignClasses[align])}>
      {children}
    </th>
  );
}

interface TdProps {
  align?: Align;
  /** Quiet grey, for dates and other secondary values. */
  muted?: boolean;
  /** Keeps the value on one line. */
  nowrap?: boolean;
  /** Digits of equal width, so numbers line up. */
  numeric?: boolean;
  /** For placing the cell only, such as a width that lets a long title truncate. */
  className?: string;
  children?: ReactNode;
}

export function Td({ align = "left", muted = false, nowrap = false, numeric = false, className, children }: TdProps) {
  return (
    <td
      className={cx("px-4 py-3 align-middle", alignClasses[align], muted && "text-muted", nowrap && "whitespace-nowrap", numeric && "tabular-nums", className)}
    >
      {children}
    </td>
  );
}

interface TableRowProps {
  /** Set when the row holds a RowLink, so the whole row reacts to the pointer. */
  linked?: boolean;
  /** Dims the row while an action on it runs, like restoring it from Trash. */
  pending?: boolean;
  children: ReactNode;
}

export function TableRow({ linked = false, pending = false, children }: TableRowProps) {
  return (
    <tr
      className={cx("border-t border-line transition-opacity first:border-t-0", linked && "relative hover:bg-paper", pending && "opacity-60")}
      aria-busy={pending || undefined}
    >
      {children}
    </tr>
  );
}

/** The real link inside a linked row. Its stretched ::after covers the row, so the whole row is clickable. */
export function RowLink({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  return (
    <Link to={to} className={cx("font-medium text-ink after:absolute after:inset-0", className)}>
      {children}
    </Link>
  );
}
