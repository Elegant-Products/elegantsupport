import { Outlet, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { ChevronDown, Keyboard, LogOut, Monitor, Moon, Palette, Sun, User } from "lucide-react";
import type { ColorScheme } from "../../shared/types";
import { useCurrentAgent } from "../api/queries";
import { Avatar, Badge } from "../components/badges";
import { Menu, MenuDivider, MenuItem, MenuLabel } from "../components/menu";
import { useAppearance } from "../theme/use-appearance";
import { Skeleton } from "../components/states";
import { Keys } from "../components/keys";
import { CommandPalette } from "../search/command-palette";
import { SearchTrigger } from "../search/search-trigger";
import { GlobalShortcuts } from "../shortcuts/global-shortcuts";
import { ShortcutHint } from "../shortcuts/shortcut-hint";
import { shortcutsReference, ShortcutsModal } from "../shortcuts/shortcuts-modal";
import { useShortcutBindings } from "../shortcuts/use-shortcut-bindings";
import { AvailabilityChoices, AvailabilityMenu, useAvailability } from "./availability";
import { LiveUpdates } from "./live-updates";
import { useRecordAppHistory } from "./app-history";
import { BackButton } from "./back-button";
import { Sidebar } from "./sidebar";

/** The frame around every signed-in page: sidebar, top bar, and the page itself. */
export function AppShell() {
  useRecordAppHistory();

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
      <BackButton />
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
