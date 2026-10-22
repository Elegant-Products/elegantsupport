import { useContext } from "react";
import { Link, Navigate } from "react-router";
import { ChevronRight } from "lucide-react";
import { formatNumber } from "../lib/format";
import { Badge } from "./badges";
import { RowList } from "./layout";
import { SectionContext, type SectionGroup, type SectionLink } from "./section-context";

interface SectionListProps {
  title: string;
  groups: SectionGroup[];
  /** Called when a section is picked, before the page changes. */
  onPick?: () => void;
}

/**
 * Every section of a page as a list, the way a phone's Settings app shows
 * them: each group's heading, then a card of full-width rows. A narrow
 * SectionLayout shows it on its index page.
 */
export function SectionList({ title, groups, onPick }: SectionListProps) {
  return (
    <nav aria-label={title} className="flex flex-col gap-6">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      {groups.map((group) => (
        <div key={group.label} className="flex flex-col gap-2">
          <h2 className="px-1 text-xs font-medium text-muted">{group.label}</h2>
          <RowList>
            {group.links.map((link) => (
              <li key={link.to} className="first:rounded-t-panel last:rounded-b-panel">
                <SectionRow link={link} onPick={onPick} />
              </li>
            ))}
          </RowList>
        </div>
      ))}
    </nav>
  );
}

/** A 48px row: icon, label, count, chevron. It takes its corners from the row, so the first and last fit the card. */
function SectionRow({ link, onPick }: { link: SectionLink; onPick?: () => void }) {
  const Icon = link.icon;
  return (
    <Link to={link.to} onClick={onPick} className="flex h-12 items-center gap-3 rounded-[inherit] px-4 font-medium text-ink hover:bg-paper">
      {Icon ? <Icon className="size-5 shrink-0 text-muted" aria-hidden="true" /> : null}
      <span className="min-w-0 flex-1 truncate">{link.label}</span>
      {link.count !== undefined ? <Badge className="tabular-nums">{formatNumber(link.count)}</Badge> : null}
      <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
    </Link>
  );
}

/**
 * A SectionLayout's index route. Narrow, it lists the sections; wide, the
 * side menu already lists them, so it goes straight to the first section.
 */
export function SectionIndex({ firstSection }: { firstSection: string }) {
  const layout = useContext(SectionContext);
  if (!layout || !layout.isNarrow) {
    return <Navigate to={firstSection} replace />;
  }

  const { focusHeadingOnArrival } = layout;
  function focusTheSectionHeading() {
    focusHeadingOnArrival.current = true;
  }

  return <SectionList title={layout.title} groups={layout.groups} onPick={focusTheSectionHeading} />;
}
