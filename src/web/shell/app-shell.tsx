import { Fragment } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { ChevronDown, Keyboard, LayoutGrid, LogOut, Monitor, Moon, Palette, Sun, User } from "lucide-react";
import type { ColorScheme } from "../../shared/types";
import { getNavItems, getSidebarHeader } from "../extensions";
import { useCurrentAgent, useInboxCounts, useWorkspace } from "../api/queries";
import { Avatar, Badge } from "../components/badges";
import { Menu, MenuDivider, MenuItem, MenuLabel } from "../components/menu";
import { useAppearance } from "../theme/use-appearance";
import { Skeleton } from "../components/states";
import { Keys } from "../components/keys";
import { BrandMark } from "./brand-mark";
import { cx } from "../lib/cx";
import { CommandPalette } from "../search/command-palette";
import { SearchTrigger } from "../search/search-trigger";
import { GlobalShortcuts } from "../shortcuts/global-shortcuts";
import { ShortcutHint } from "../shortcuts/shortcut-hint";
import { shortcutsReference, ShortcutsModal } from "../shortcuts/shortcuts-modal";
import { useShortcutBindings } from "../shortcuts/use-shortcut-bindings";
import { AvailabilityChoices, AvailabilityMenu, useAvailability } from "./availability";
import { LiveUpdates } from "./live-updates";

/** The frame around every signed-in page: sidebar, top bar, and the page itself. */
export function AppShell() {
  return (
    <div className="flex h-full min-h-0">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <main className="min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
      <GlobalShortcuts />
      <LiveUpdates />
      <CommandPalette />
      <ShortcutsModal />
    </div>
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
  const { t } = useTranslation();
  const workspace = useWorkspace();
  return (
    <div className="flex w-full items-center gap-2.5 px-2 max-md:justify-center max-md:px-0">
      <BrandMark />
      <div className="flex min-w-0 flex-col max-md:hidden">
        <span className="text-[13px] leading-tight font-semibold text-white">{t("appName")}</span>
        {workspace.data ? (
          <span className="truncate text-xs leading-tight text-side-muted">{workspace.data.name}</span>
        ) : (
          <Skeleton className="mt-1 h-2.5 w-20 opacity-30" />
        )}
      </div>
    </div>
  );
}

function Sidebar() {
  const { t } = useTranslation();
  const counts = useInboxCounts();
  const location = useLocation();
  const navItems = getNavItems();

  return (
    <aside className="flex w-[216px] shrink-0 flex-col bg-deep text-side-text max-md:w-16">
      <div className="flex h-14 items-center px-2">
        <SidebarHeader />
      </div>

      <nav aria-label={t("nav.mainNavigation")} className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 pt-2">
        {navItems.map((item) => {
          const Icon = item.icon;
          const showCount = item.id === "inbox" && counts.data && counts.data.unassigned > 0;
          const isOpen = location.pathname.startsWith(item.path);
          const Subnav = item.subnav;
          return (
            <Fragment key={item.id}>
              <NavLink
                to={item.path}
                className={({ isActive }) =>
                  cx(
                    "relative flex h-9 items-center gap-2.5 rounded-md px-2.5 text-[13px] font-medium transition-colors max-md:justify-center",
                    isActive ? "bg-side-active text-white" : "text-side-text hover:bg-side-hover",
                  )
                }
              >
                <Icon className="size-[18px] shrink-0" />
                <span className="flex-1 truncate max-md:hidden">{t(item.labelKey)}</span>
                {showCount ? (
                  <span className="rounded-full bg-white px-1.5 text-[11px] leading-5 font-semibold text-deep max-md:hidden">{counts.data?.unassigned}</span>
                ) : null}
                {item.shortcutId ? <ShortcutHint actionId={item.shortcutId} /> : null}
              </NavLink>
              {isOpen && Subnav ? <Subnav /> : null}
            </Fragment>
          );
        })}
      </nav>

      <div className="px-2 pb-3">
        <NavLink
          to="/dev/components"
          className={({ isActive }) =>
            cx(
              "flex h-8 items-center gap-2.5 rounded-md px-2.5 text-xs transition-colors max-md:justify-center",
              isActive ? "bg-side-active text-white" : "text-side-muted hover:bg-side-hover",
            )
          }
        >
          <LayoutGrid className="size-4 shrink-0" />
          <span className="max-md:hidden">{t("nav.components")}</span>
        </NavLink>
      </div>
    </aside>
  );
}

function TopBar() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const agent = useCurrentAgent();
  // Also applies the agent's saved colours as soon as they load.
  const { appearance, change } = useAppearance();
  const { bindings } = useShortcutBindings();
  const shortcutsCombo = bindings["global.shortcuts"];
  const { availability, change: changeAvailability } = useAvailability();

  function setScheme(scheme: ColorScheme) {
    change({ scheme });
  }

  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-surface px-4">
      <SearchTrigger />
      <Badge tone="warn" className="max-xl:hidden">
        {t("mock.banner")}
      </Badge>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        <AvailabilityMenu availability={availability} onChange={changeAvailability} />
        <Menu
          align="end"
          trigger={(props) => (
            <button
              type="button"
              {...props}
              aria-label={t("topbar.account")}
              className="relative flex h-control-sm items-center gap-2 rounded-control px-1.5 hover:bg-sunken"
            >
              <ShortcutHint actionId="global.toggleTheme" />
              {agent.data ? <Avatar name={agent.data.name} size={26} /> : <Skeleton className="size-[26px] rounded-full" />}
              <span className="text-[13px] font-medium text-ink max-sm:hidden">{agent.data?.name}</span>
              <ChevronDown className="size-4 text-muted" aria-hidden="true" />
            </button>
          )}
        >
          <MenuItem icon={<User className="size-4" />} onSelect={() => navigate("/people/staff/agents")}>
            {t("topbar.profile")}
          </MenuItem>
          <MenuItem icon={<Palette className="size-4" />} onSelect={() => navigate("/settings/appearance")}>
            {t("appearance:menu.appearance")}
          </MenuItem>
          <MenuItem
            icon={<Keyboard className="size-4" />}
            hint={shortcutsCombo ? <Keys combo={shortcutsCombo} /> : undefined}
            onSelect={shortcutsReference.open}
          >
            {t("shortcuts:reference.menuItem")}
          </MenuItem>
          <MenuDivider />
          <MenuLabel>{t("availability.label")}</MenuLabel>
          <AvailabilityChoices availability={availability} onChange={changeAvailability} />
          <MenuDivider />
          <MenuLabel>{t("appearance:menu.theme")}</MenuLabel>
          <MenuItem icon={<Sun className="size-4" />} selected={appearance?.scheme === "light"} onSelect={() => setScheme("light")}>
            {t("appearance:menu.light")}
          </MenuItem>
          <MenuItem icon={<Moon className="size-4" />} selected={appearance?.scheme === "dark"} onSelect={() => setScheme("dark")}>
            {t("appearance:menu.dark")}
          </MenuItem>
          <MenuItem icon={<Monitor className="size-4" />} selected={appearance?.scheme === "system"} onSelect={() => setScheme("system")}>
            {t("appearance:menu.system")}
          </MenuItem>
          <MenuDivider />
          <MenuItem icon={<LogOut className="size-4" />} onSelect={() => navigate("/sign-in")}>
            {t("topbar.signOut")}
          </MenuItem>
        </Menu>
      </div>
    </header>
  );
}
