import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { ChevronDown, Keyboard, LogOut, Monitor, Moon, Palette, Sun, User } from "lucide-react";
import type { ColorScheme } from "../../shared/types";
import { usesMockApi } from "../api";
import { useCurrentAgent, useSignOut } from "../api/queries";
import { Avatar, Badge } from "../components/badges";
import { agentAvatar } from "../lib/agent-avatar";
import { IconButton } from "../components/button";
import { Keys } from "../components/keys";
import { Menu, MenuDivider, MenuItem, MenuLabel } from "../components/menu";
import { Skeleton } from "../components/states";
import { useToast } from "../components/toast";
import { NotificationBell } from "../notifications/notification-bell";
import { clearAllDrafts } from "../screens/inbox/drafts";
import { SearchTrigger } from "../search/search-trigger";
import { SetupChecklistMenuItem } from "../setup/setup-menu-item";
import { shortcutsReference } from "../shortcuts/shortcuts-modal";
import { useShortcutBindings } from "../shortcuts/use-shortcut-bindings";
import { useAppearance } from "../theme/use-appearance";
import { AvailabilityChoices, AvailabilityMenu, useAvailability } from "./availability";
import { BackButton } from "./back-button";
import { NavDrawerButton } from "./nav-drawer";
import { ThemeSwitch } from "./theme-switch";

/**
 * The menu button (phones only), Back and search on the left; status,
 * shortcuts, notifications, the theme switch and the account menu on the
 * right. The bar is a size container: when it is narrow, search becomes an
 * icon, and the status, shortcuts and theme controls step back into the
 * account menu, which has all three.
 */
export function TopBar() {
  const { t } = useTranslation();
  const { availability, change: changeAvailability } = useAvailability();

  return (
    <header className="@container flex h-14 shrink-0 items-center gap-3 border-b border-line bg-surface px-4">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <NavDrawerButton />
        <BackButton />
        <SearchTrigger />
        {usesMockApi ? (
          <Badge tone="warn" className="max-xl:hidden">
            {t("mock.banner")}
          </Badge>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <div className="flex items-center gap-2 @max-lg:hidden">
          <AvailabilityMenu availability={availability} onChange={changeAvailability} />
          <IconButton label={t("shortcuts:reference.menuItem")} size="small" onClick={shortcutsReference.open}>
            <Keyboard className="size-4" aria-hidden="true" />
          </IconButton>
        </div>
        <NotificationBell />
        <div className="flex @max-lg:hidden">
          <ThemeSwitch />
        </div>
        <AccountMenu />
      </div>
    </header>
  );
}

function AccountMenu() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const agent = useCurrentAgent();
  // Also applies the agent's saved colours as soon as they load.
  const { appearance, change } = useAppearance();
  const { bindings } = useShortcutBindings();
  const shortcutsCombo = bindings["global.shortcuts"];
  const { availability, change: changeAvailability } = useAvailability();
  const signOut = useSignOut();
  const { showToast } = useToast();

  function setScheme(scheme: ColorScheme) {
    change({ scheme });
  }

  function signOutAndLeave() {
    signOut.mutate(undefined, {
      onSuccess: () => {
        clearAllDrafts();
        navigate("/sign-in");
      },
      onError: () => showToast(t("topbar.signOutFailed"), "info"),
    });
  }

  return (
    <Menu
      align="end"
      trigger={(props) => (
        <button
          type="button"
          {...props}
          aria-label={t("topbar.account")}
          className="flex h-control-sm items-center gap-2 rounded-control px-1.5 hover:bg-sunken"
        >
          {agent.data ? <Avatar {...agentAvatar(agent.data)} size={26} /> : <Skeleton className="size-[26px] rounded-full" />}
          <span className="text-[13px] font-medium text-ink @max-2xl:hidden">{agent.data?.name}</span>
          <ChevronDown className="size-4 text-muted" aria-hidden="true" />
        </button>
      )}
    >
      <MenuItem icon={<User className="size-4" />} onSelect={() => navigate("/settings/profile")}>
        {t("topbar.profile")}
      </MenuItem>
      <MenuItem icon={<Palette className="size-4" />} onSelect={() => navigate("/settings/appearance")}>
        {t("appearance:menu.appearance")}
      </MenuItem>
      <MenuItem icon={<Keyboard className="size-4" />} hint={shortcutsCombo ? <Keys combo={shortcutsCombo} /> : undefined} onSelect={shortcutsReference.open}>
        {t("shortcuts:reference.menuItem")}
      </MenuItem>
      <SetupChecklistMenuItem />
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
      <MenuItem icon={<LogOut className="size-4" />} onSelect={signOutAndLeave}>
        {t("topbar.signOut")}
      </MenuItem>
    </Menu>
  );
}
