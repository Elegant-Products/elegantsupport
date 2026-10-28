import { useContext, useRef, type ReactNode } from "react";
import { NavLink } from "react-router";
import { showsOnlyThePage } from "../embed";
import { cx } from "../lib/cx";
import { formatNumber } from "../lib/format";
import { useIsNarrowerThan } from "../lib/use-is-narrower-than";
import { PageFrame, PageHeader } from "./layout";
import { SectionContext, type SectionContextValue, type SectionGroup, type SectionLink } from "./section-context";
import { SectionSwitcher } from "./section-switcher";

/**
 * A page split into sections: Settings, People and Trash use it.
 *
 * Wide, the page title and a grouped menu of section links sit on the left
 * and the chosen section on the right.
 *
 * Narrow, there is no side menu. The index route (SectionIndex) lists the
 * sections like a phone's Settings app, and each section shows only its
 * content, with its heading (SectionPage) as a switcher to the other sections.
 *
 * The layout measures its own width rather than using a container query,
 * because the index route has to know it: wide, it goes straight to the
 * first section. Routed pages pass <Outlet /> as the children. The section's
 * column is a size container.
 */

/** Below this width the side menu doesn't fit beside the section: Tailwind's @2xl container size. */
const NARROW_BELOW_REM = 42;

interface SectionLayoutProps {
  title: string;
  /** Groups without links are left out. */
  groups: SectionGroup[];
  children: ReactNode;
}

export function SectionLayout({ title, groups, children }: SectionLayoutProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const measuredNarrow = useIsNarrowerThan(frameRef, NARROW_BELOW_REM);
  // A page framed on the marketing site (embed.ts) shows only its section: no menu, and a plain heading.
  const isNarrow = showsOnlyThePage ? false : measuredNarrow;
  const focusHeadingOnArrival = useRef(false);
  const groupsWithLinks = groups.filter((group) => group.links.length > 0);

  // Nothing draws until the width is known, so the index never sends a phone to the first section.
  let content: ReactNode = null;
  if (isNarrow !== undefined) {
    const layout: SectionContextValue = { title, groups: groupsWithLinks, isNarrow, focusHeadingOnArrival };
    content = (
      <SectionContext.Provider value={layout}>
        {isNarrow || showsOnlyThePage ? null : <SectionSideMenu title={title} groups={groupsWithLinks} />}
        <div className="@container min-w-0 flex-1">{children}</div>
      </SectionContext.Provider>
    );
  }

  return (
    <PageFrame width="wide">
      <div ref={frameRef} className="flex gap-8">
        {content}
      </div>
    </PageFrame>
  );
}

function SectionSideMenu({ title, groups }: { title: string; groups: SectionGroup[] }) {
  return (
    <nav aria-label={title} className="flex w-52 shrink-0 flex-col gap-4">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      {groups.map((group) => (
        <SectionLinkGroup key={group.label} group={group} />
      ))}
    </nav>
  );
}

function SectionLinkGroup({ group }: { group: SectionGroup }) {
  return (
    <div className="flex flex-col gap-0.5">
      <p className="px-2.5 pb-1 text-xs font-medium text-muted">{group.label}</p>
      {group.links.map((link) => (
        <NavLink
          key={link.to}
          to={link.to}
          className={({ isActive }) =>
            cx(
              "flex h-8 items-center gap-2 rounded-md px-2.5 text-[13px] font-medium transition-colors",
              isActive ? "bg-brand-50 text-brand-ink" : "text-text hover:bg-sunken",
            )
          }
        >
          <SectionLinkContent link={link} />
        </NavLink>
      ))}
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

/**
 * One section's frame: its heading, optional actions on the right, then the
 * content. In a narrow SectionLayout the heading is a switcher to the other sections.
 */
export function SectionPage({ title, description, actions, children }: { title: string; description: string; actions?: ReactNode; children: ReactNode }) {
  const layout = useContext(SectionContext);

  let heading: ReactNode = title;
  if (layout && layout.isNarrow) {
    heading = <SectionSwitcher title={title} layout={layout} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={heading} description={description} actions={actions} />
      {children}
    </div>
  );
}
