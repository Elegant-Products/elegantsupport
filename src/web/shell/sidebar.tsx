import { Fragment, type ReactNode } from "react";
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
 * The main navigation, drawn once by SidebarContent and shown in one of two
 * containers: this sidebar from md up, and the NavDrawer below md, opened by
 * the top bar's menu button.
 *
 * Full width, the sidebar shows each page's icon and name, and the open
 * page's subnav. When the agent collapses it, it is a rail with each page's
 * title in small text under its icon (the `rail:` classes). The drawer always
 * shows the full layout.
 */
export function Sidebar() {
  const { collapsed } = useSidebarCollapsed();

  return (
    <aside data-sidebar={collapsed ? "rail" : "full"} className="flex w-[216px] shrink-0 flex-col bg-deep text-side-text max-md:hidden rail:w-[84px]">
      <SidebarContent />
    </aside>
  );
}

/**
 * The workspace header, the nav items and the footer rows. Both the sidebar and the drawer show exactly this.
 * `headerAction` sits at the end of the header row: the drawer's close button.
 */
export function SidebarContent({ headerAction }: { headerAction?: ReactNode }) {
  const { t } = useTranslation();
  const navItems = getNavItems();

  return (
    <>
      <div className="flex h-14 shrink-0 items-center gap-1 px-2 rail:justify-center">
        <div className="min-w-0 flex-1">
          <SidebarHeader />
        </div>
        {headerAction}
      </div>

      <nav aria-label={t("nav.mainNavigation")} className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 pt-2 rail:gap-1 rail:px-0.5">
        {navItems.map((item) => (
          <SidebarItem key={item.id} item={item} />
        ))}
      </nav>

      <div className="flex flex-col gap-0.5 px-2 pb-3 rail:gap-1 rail:px-0.5">
        <ComponentsLink />
        <CollapseToggle />
      </div>
    </>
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

/** On the rail, an item stacks its icon over its title, centred, with 6px of padding each side so no title touches the edges. */
const railItemClasses = "rail:h-auto rail:flex-col rail:gap-1 rail:px-1.5 rail:py-2 rail:text-[11px] rail:leading-tight";

/** The item's title: beside the icon full width; under it on the rail, wrapping within the item's padding (never cut short). */
const itemTitleClasses = "min-w-0 flex-1 truncate rail:w-full rail:flex-none rail:text-center rail:break-words rail:whitespace-normal";

function navItemClasses(isActive: boolean): string {
  return cx(
    "relative flex h-9 shrink-0 items-center gap-2.5 rounded-md px-2.5 text-[13px] font-medium transition-colors max-md:h-10",
    railItemClasses,
    isActive ? "bg-side-active text-white" : "text-side-text hover:bg-side-hover",
  );
}

function SidebarItem({ item }: { item: NavItem }) {
  const { t } = useTranslation();
  const counts = useInboxCounts();
  const location = useLocation();
  const Icon = item.icon;
  const Subnav = item.subnav;
  const unassigned = counts.data ? counts.data.unassigned : 0;
  const showCount = item.id === "inbox" && unassigned > 0;
  const isOpen = location.pathname.startsWith(item.path);

  return (
    <Fragment>
      <NavLink to={item.path} className={({ isActive }) => navItemClasses(isActive)}>
        <span className="relative flex shrink-0">
          <Icon className="size-[18px]" />
          {showCount ? <IconCount count={unassigned} /> : null}
        </span>
        <span className={itemTitleClasses}>{t(item.labelKey)}</span>
        {showCount ? <InlineCount count={unassigned} /> : null}
        {item.shortcutId ? <ShortcutHint actionId={item.shortcutId} /> : null}
      </NavLink>
      {isOpen && Subnav ? <Subnav /> : null}
    </Fragment>
  );
}

/** The inbox's unassigned count at the end of the row, full width only. */
function InlineCount({ count }: { count: number }) {
  return <span className="rounded-full bg-white px-1.5 text-[11px] leading-5 font-semibold text-deep tabular-nums rail:hidden">{count}</span>;
}

/** The same count on the icon's top-right corner, on the rail only. */
function IconCount({ count }: { count: number }) {
  return (
    <span
      aria-hidden="true"
      className="absolute -top-1.5 -right-2.5 hidden h-4 min-w-4 items-center justify-center rounded-full bg-white px-1 text-[10px] leading-none font-semibold text-deep tabular-nums rail:flex"
    >
      {count}
    </span>
  );
}

/** The rows at the bottom of the sidebar share one look. */
function footerRowClasses(isActive: boolean): string {
  return cx(
    "relative flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-xs transition-colors max-md:h-10",
    railItemClasses,
    isActive ? "bg-side-active text-white" : "text-side-muted hover:bg-side-hover",
  );
}

function ComponentsLink() {
  const { t } = useTranslation();
  return (
    <NavLink to="/dev/components" className={({ isActive }) => footerRowClasses(isActive)}>
      <LayoutGrid className="size-4 shrink-0" />
      <span className={itemTitleClasses}>{t("nav.components")}</span>
    </NavLink>
  );
}

/** Collapses the sidebar to the rail and back. The drawer on phones has no rail, so it isn't there. */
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
    <button type="button" onClick={toggle} className={cx(footerRowClasses(false), "max-md:hidden")}>
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      <span className={itemTitleClasses}>{label}</span>
      <ShortcutHint actionId="global.toggleSidebar" />
    </button>
  );
}
