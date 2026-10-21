import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { ChevronsUpDown, Plus, Settings } from "lucide-react";
import { Menu, MenuDivider, MenuItem, MenuLabel } from "../components/menu";
import { Skeleton } from "../components/states";
import { useToast } from "../components/toast";
import { BrandMark } from "../shell/brand-mark";
import { cx } from "../lib/cx";
import { initials } from "../lib/format";
import { useSwitchWorkspace, useWorkspaces } from "./queries";
import type { WorkspaceMembership } from "./api";

/**
 * The sidebar's top-left: the current workspace, and a menu to switch to
 * another one or create a new one. Cloud only; the self-hosted app shows its
 * single workspace's name here instead.
 */
export function WorkspaceSwitcher() {
  const { t } = useTranslation("cloud");
  const navigate = useNavigate();
  const { showToast } = useToast();
  const workspaces = useWorkspaces();
  const switchWorkspace = useSwitchWorkspace();
  const current = workspaces.data?.find((membership) => membership.current);

  function switchTo(membership: WorkspaceMembership) {
    if (membership.current) {
      return;
    }
    switchWorkspace.mutate(membership.workspaceId, {
      onSuccess: () => {
        showToast(t("workspaces.switched", { name: membership.name }));
        navigate("/inbox/unassigned");
      },
      onError: () => showToast(t("workspaces.switchFailed"), "info"),
    });
  }

  return (
    <Menu
      width={260}
      trigger={(props) => (
        <button
          type="button"
          {...props}
          aria-label={t("workspaces.switcherLabel", { name: current?.name ?? "" })}
          className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-side-hover max-md:justify-center max-md:px-0"
        >
          <BrandMark />
          <span className="flex min-w-0 flex-1 flex-col max-md:hidden">
            <span className="text-[13px] leading-tight font-semibold text-white">{t("common:appName")}</span>
            {current ? (
              <span className="truncate text-xs leading-tight text-side-muted">{current.name}</span>
            ) : (
              <Skeleton className="mt-1 h-2.5 w-20 opacity-30" />
            )}
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-side-muted max-md:hidden" aria-hidden="true" />
        </button>
      )}
    >
      <MenuLabel>{t("workspaces.menuTitle")}</MenuLabel>
      {workspaces.isError ? <p className="px-2 py-2 text-[13px] text-danger">{t("workspaces.loadFailed")}</p> : null}
      {workspaces.data?.map((membership) => (
        <MenuItem
          key={membership.workspaceId}
          selected={membership.current}
          icon={<WorkspaceMark name={membership.name} />}
          hint={t(`workspaces.roles.${membership.role}`)}
          onSelect={() => switchTo(membership)}
        >
          {membership.name}
        </MenuItem>
      ))}
      <MenuDivider />
      <MenuItem icon={<Plus className="size-4" />} onSelect={() => navigate("/workspaces/new")}>
        {t("workspaces.create")}
      </MenuItem>
      <MenuItem icon={<Settings className="size-4" />} onSelect={() => navigate("/settings/workspace")}>
        {t("workspaces.settings")}
      </MenuItem>
    </Menu>
  );
}

/** A workspace's initials on a square tile, so workspaces never look like people. */
export function WorkspaceMark({ name, size = "small" }: { name: string; size?: "small" | "large" }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        "flex shrink-0 items-center justify-center rounded-md bg-sunken font-semibold text-ink",
        size === "small" ? "size-5 text-[10px]" : "size-10 text-sm",
      )}
    >
      {initials(name)}
    </span>
  );
}
