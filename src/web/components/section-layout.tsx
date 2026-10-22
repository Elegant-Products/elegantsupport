import type { ComponentType, ReactNode } from "react";
import { NavLink } from "react-router";
import { cx } from "../lib/cx";
import { formatNumber } from "../lib/format";
import { PageFrame, PageHeader } from "./layout";

/**
 * A page split into sections: the page title and a grouped list of section
 * links on the left, the chosen section on the right. Settings and People use
 * it. When the page is narrow (PageFrame's container), the list sits above the
 * section and its links wrap. The section's column is a size container too.
 * Routed pages pass <Outlet /> as the children, and each section draws its
 * heading with SectionPage.
 */

export interface SectionLink {
  to: string;
  label: string;
  icon?: ComponentType<{ className?: string }>;
  /** Shown on the right of the link, like the number of items in a Trash tab. */
  count?: number;
}

export interface SectionGroup {
  label: string;
  links: SectionLink[];
}

interface SectionLayoutProps {
  title: string;
  /** Groups without links are left out. */
  groups: SectionGroup[];
  children: ReactNode;
}

export function SectionLayout({ title, groups, children }: SectionLayoutProps) {
  const groupsWithLinks = groups.filter((group) => group.links.length > 0);

  return (
    <PageFrame width="wide">
      <div className="flex gap-8 @max-2xl:flex-col @max-2xl:gap-4">
        <nav aria-label={title} className="flex w-52 shrink-0 flex-col gap-4 @max-2xl:w-full">
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          {groupsWithLinks.map((group) => (
            <SectionLinkGroup key={group.label} group={group} />
          ))}
        </nav>
        <div className="@container min-w-0 flex-1">{children}</div>
      </div>
    </PageFrame>
  );
}

function SectionLinkGroup({ group }: { group: SectionGroup }) {
  return (
    <div className="flex flex-col gap-0.5">
      <p className="px-2.5 pb-1 text-xs font-medium text-muted">{group.label}</p>
      <div className="flex flex-col gap-0.5 @max-2xl:flex-row @max-2xl:flex-wrap">
        {group.links.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            className={({ isActive }) =>
              cx(
                "flex h-8 items-center gap-2 rounded-md px-2.5 text-[13px] font-medium transition-colors max-sm:h-10",
                isActive ? "bg-brand-50 text-brand-ink" : "text-text hover:bg-sunken",
              )
            }
          >
            <SectionLinkContent link={link} />
          </NavLink>
        ))}
      </div>
    </div>
  );
}

function SectionLinkContent({ link }: { link: SectionLink }) {
  const Icon = link.icon;
  return (
    <>
      {Icon ? <Icon className="size-4 shrink-0" aria-hidden="true" /> : null}
      <span className="min-w-0 flex-1 truncate">{link.label}</span>
      {link.count !== undefined ? <span className="text-xs font-normal text-muted tabular-nums">{formatNumber(link.count)}</span> : null}
    </>
  );
}

/** One section's frame: its heading, optional actions on the right, then the content. */
export function SectionPage({ title, description, actions, children }: { title: string; description: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={title} description={description} actions={actions} />
      {children}
    </div>
  );
}
