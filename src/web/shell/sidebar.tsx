import { Fragment } from "react";
import { NavLink, useLocation } from "react-router";
import { useTranslation } from "react-i18next";
import { LayoutGrid, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { getNavItems, getSidebarHeader, type NavItem } from "../extensions";
import { useInboxCounts, useWorkspace } from "../api/queries";
import { cx } from "../lib/cx";
import { ShortcutHint } from "../shortcuts/shortcut-hint";
import { BrandMark } from "./brand-mark";
import { useSidebarCollapsed } from "./use-sidebar";
import { WorkspaceTitle } from "./workspace-title";

/**
 * The main sidebar. Full width, it shows each page's icon and name, and the
 * open page's subnav. As an icon rail (always on phones, and on wider
 * screens when the agent collapses it) it shows only icons, each with its
 * name as a tooltip; the `rail:` classes style that.
 */
export function Sidebar() {
  const { t } = useTranslation();
  const { collapsed } = useSidebarCollapsed();
  const navItems = getNavItems();

  return (
    <aside data-sidebar={collapsed ? "rail" : "full"} className="flex w-[216px] shrink-0 flex-col bg-deep text-side-text rail:w-16">
      <div className="flex h-14 items-center px-2">
        <SidebarHeader />
      </div>

      <nav aria-label={t("nav.mainNavigation")} className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 pt-2">
        {navItems.map((item) => (
          <SidebarItem key={item.id} item={item} collapsed={collapsed} />
        ))}
      </nav>

      <div className="flex flex-col gap-0.5 px-2 pb-3">
        <ComponentsLink collapsed={collapsed} />
        <CollapseToggle />
      </div>
    </aside>
  );
}

/** The workspace's name, unless an extension (the cloud's workspace switcher) replaces it. */
function SidebarHeader() {
  const Replacement = getSidebarHeader();
  if (Replacement) {
    return <Replacement />;
  }
  return <WorkspaceName />;
}

function WorkspaceName() {
  const workspace = useWorkspace();
  return (
    <div className="flex w-full items-center gap-2.5 px-2 rail:justify-center rail:px-0">
      <BrandMark />
      <div className="flex min-w-0 flex-col rail:hidden">
        <WorkspaceTitle workspaceName={workspace.data?.name} />
      </div>
    </div>
  );
}

/** The name shows as a tooltip only on the collapsed rail; full width, it is already on screen. */
function railTooltip(collapsed: boolean, label: string): string | undefined {
  if (collapsed) {
    return label;
  }
  return undefined;
}

function SidebarItem({ item, collapsed }: { item: NavItem; collapsed: boolean }) {
  const { t } = useTranslation();
  const counts = useInboxCounts();
  const location = useLocation();
  const Icon = item.icon;
  const Subnav = item.subnav;
  const label = t(item.labelKey);
  const unassigned = counts.data ? counts.data.unassigned : 0;
  const showCount = item.id === "inbox" && unassigned > 0;
  const isOpen = location.pathname.startsWith(item.path);

  return (
    <Fragment>
      <NavLink
        to={item.path}
        title={railTooltip(collapsed, label)}
        className={({ isActive }) =>
          cx(
            "relative flex h-9 items-center gap-2.5 rounded-md px-2.5 text-[13px] font-medium transition-colors rail:justify-center",
            isActive ? "bg-side-active text-white" : "text-side-text hover:bg-side-hover",
          )
        }
      >
        <Icon className="size-[18px] shrink-0" />
        <span className="flex-1 truncate rail:sr-only">{label}</span>
        {showCount ? <span className="rounded-full bg-white px-1.5 text-[11px] leading-5 font-semibold text-deep rail:hidden">{unassigned}</span> : null}
        {item.shortcutId ? <ShortcutHint actionId={item.shortcutId} /> : null}
      </NavLink>
      {isOpen && Subnav ? <Subnav /> : null}
    </Fragment>
  );
}

/** The rows at the bottom of the sidebar share one look. */
function footerRowClasses(isActive: boolean): string {
  return cx(
    "relative flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-xs transition-colors rail:justify-center",
    isActive ? "bg-side-active text-white" : "text-side-muted hover:bg-side-hover",
  );
}

function ComponentsLink({ collapsed }: { collapsed: boolean }) {
  const { t } = useTranslation();
  const label = t("nav.components");
  return (
    <NavLink to="/dev/components" title={railTooltip(collapsed, label)} className={({ isActive }) => footerRowClasses(isActive)}>
      <LayoutGrid className="size-4 shrink-0" />
      <span className="rail:sr-only">{label}</span>
    </NavLink>
  );
}

/** Collapses the sidebar to the icon rail and back. Phones always show the rail, so it isn't there. */
function CollapseToggle() {
  const { t } = useTranslation();
  const { collapsed, toggle } = useSidebarCollapsed();

  let label = t("sidebar.collapse");
  let Icon = PanelLeftClose;
  if (collapsed) {
    label = t("sidebar.expand");
    Icon = PanelLeftOpen;
  }

  return (
    <button type="button" onClick={toggle} title={railTooltip(collapsed, label)} className={cx(footerRowClasses(false), "max-md:hidden")}>
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      <span className="rail:sr-only">{label}</span>
      <ShortcutHint actionId="global.toggleSidebar" />
    </button>
  );
}
