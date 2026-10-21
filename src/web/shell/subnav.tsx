import type { ReactNode } from "react";
import { Link } from "react-router";
import { cx } from "../lib/cx";

/**
 * The extra links under a sidebar item while its page is open: the inbox
 * views, People's Customers and Staff. A NavItem's `subnav` is built from these.
 */

export function Subnav({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-4 pt-1 pb-2 pl-3 max-md:hidden">{children}</div>;
}

/** Links under a small heading, like "Mailboxes" or "Tags". */
export function SubnavGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-px">
      <p className="px-2.5 pb-1 text-[11px] font-medium text-side-muted">{label}</p>
      {children}
    </div>
  );
}

export function SubnavLink({ to, active, children }: { to: string; active: boolean; children: ReactNode }) {
  return (
    <Link
      to={to}
      aria-current={active ? "page" : undefined}
      className={cx(
        "flex h-7 items-center gap-2 rounded-md px-2.5 text-[13px] transition-colors",
        active ? "bg-side-active font-medium text-white" : "text-side-text hover:bg-side-hover",
      )}
    >
      {children}
    </Link>
  );
}
