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
  /** Below this width the table scrolls sideways instead of squeezing its columns. */
  minWidth?: number;
  children: ReactNode;
}

const DEFAULT_MIN_WIDTH = 640;

/**
 * A table inside a bordered card, scrolling sideways on narrow screens.
 * The card is a size container, so a column marked `hideWhenNarrow` drops out
 * when the table itself is narrow, whatever the window width. It is
 * relative, so absolutely placed pieces inside (screen-reader-only labels)
 * scroll with the table instead of widening the page.
 */
export function Table({ caption, busy = false, minWidth = DEFAULT_MIN_WIDTH, children }: TableProps) {
  return (
    <div
      className={cx("@container relative overflow-x-auto rounded-panel border border-line bg-surface transition-opacity", busy && "opacity-60")}
      aria-busy={busy || undefined}
    >
      <table className="w-full border-collapse text-left text-[13px]" style={{ minWidth }}>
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
/** Hides a secondary column while the table is narrower than 36rem. Give the column's Th and every Td the same flag. */
const narrowHiddenClass = "@max-xl:hidden";

interface ThProps {
  align?: Align;
  hideWhenNarrow?: boolean;
  children: ReactNode;
}

export function Th({ align = "left", hideWhenNarrow = false, children }: ThProps) {
  return (
    <th scope="col" className={cx("bg-sunken px-4 py-2.5 text-xs font-medium text-muted", alignClasses[align], hideWhenNarrow && narrowHiddenClass)}>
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
  /** Drops the cell while the table is narrow; see Th. */
  hideWhenNarrow?: boolean;
  /** For placing the cell only, such as a width that lets a long title truncate. */
  className?: string;
  children?: ReactNode;
}

export function Td({ align = "left", muted = false, nowrap = false, numeric = false, hideWhenNarrow = false, className, children }: TdProps) {
  return (
    <td
      className={cx(
        "px-4 py-3 align-middle",
        alignClasses[align],
        muted && "text-muted",
        nowrap && "whitespace-nowrap",
        numeric && "tabular-nums",
        hideWhenNarrow && narrowHiddenClass,
        className,
      )}
    >
      {children}
    </td>
  );
}

interface TableRowProps {
  /** Set when the row holds a RowLink or RowButton, so the whole row reacts to the pointer. */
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

/** Like RowLink, for a row that opens a dialog. */
export function RowButton({ onClick, className, children }: { onClick: () => void; className?: string; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={cx("text-left font-medium text-ink after:absolute after:inset-0", className)}>
      {children}
    </button>
  );
}
