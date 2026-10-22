import { Fragment, useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router";
import { ChevronDown } from "lucide-react";
import { formatNumber } from "../lib/format";
import { Menu, MenuDivider, MenuItem, MenuLabel } from "./menu";
import { isCurrentSection, type SectionContextValue, type SectionLink } from "./section-context";

/**
 * A section's heading when its layout is narrow: the section's title as a
 * button that opens every section, by group, so people can jump between
 * sections without going back to the list.
 */
export function SectionSwitcher({ title, layout }: { title: string; layout: SectionContextValue }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const { focusHeadingOnArrival } = layout;

  useEffect(() => {
    if (focusHeadingOnArrival.current) {
      focusHeadingOnArrival.current = false;
      buttonRef.current?.focus();
    }
  }, [focusHeadingOnArrival]);

  function goTo(link: SectionLink) {
    focusHeadingOnArrival.current = true;
    navigate(link.to);
  }

  return (
    <Menu
      width={280}
      trigger={(props) => (
        <button ref={buttonRef} type="button" {...props} className="-mx-1.5 flex min-w-0 items-center gap-1 rounded-control px-1.5 text-left hover:bg-sunken">
          <span className="min-w-0 truncate">{title}</span>
          <ChevronDown className="size-5 shrink-0 text-muted" aria-hidden="true" />
        </button>
      )}
    >
      {layout.groups.map((group, index) => (
        <Fragment key={group.label}>
          {index > 0 ? <MenuDivider /> : null}
          <MenuLabel>{group.label}</MenuLabel>
          {group.links.map((link) => (
            <SwitcherItem key={link.to} link={link} selected={isCurrentSection(link, pathname)} onSelect={() => goTo(link)} />
          ))}
        </Fragment>
      ))}
    </Menu>
  );
}

function SwitcherItem({ link, selected, onSelect }: { link: SectionLink; selected: boolean; onSelect: () => void }) {
  const Icon = link.icon;
  const icon = Icon ? <Icon className="size-4" /> : undefined;
  const count = link.count !== undefined ? formatNumber(link.count) : undefined;

  return (
    <MenuItem icon={icon} hint={count} selected={selected} onSelect={onSelect}>
      {link.label}
    </MenuItem>
  );
}
