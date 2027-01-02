import { useEffect } from "react";
import { Outlet } from "react-router";
import { useRefreshSetupChecklistOnWrites } from "../api/queries";
import { openEmbeddedPalette, showsOnlyThePage } from "../embed";
import { ExtensionSlot } from "../extensions";
import { CommandPalette } from "../search/command-palette";
import { GlobalShortcuts } from "../shortcuts/global-shortcuts";
import { ShortcutsModal } from "../shortcuts/shortcuts-modal";
import { AppBadge } from "./app-badge";
import { useRecordAppHistory } from "./app-history";
import { LiveUpdates } from "./live-updates";
import { NavDrawer } from "./nav-drawer";
import { Sidebar } from "./sidebar";
import { TopBar } from "./top-bar";

/** The frame around every signed-in page: sidebar (a drawer on phones), top bar, and the page itself. */
export function AppShell() {
  useRecordAppHistory();
  useRefreshSetupChecklistOnWrites();
  useEffect(openEmbeddedPalette, []);

  return (
    <div className="flex h-full min-h-0">
      {/* A frame on the marketing site (embed.ts) shows the page alone; shortcuts and the palette still work. */}
      {showsOnlyThePage ? null : <Sidebar />}
      <div className="flex min-w-0 flex-1 flex-col">
        {showsOnlyThePage ? null : <TopBar />}
        {showsOnlyThePage ? null : <ExtensionSlot name="shell.notice" />}
        <main className="min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
      <GlobalShortcuts />
      <LiveUpdates />
      <AppBadge />
      {showsOnlyThePage ? null : <NavDrawer />}
      <CommandPalette />
      <ShortcutsModal />
    </div>
  );
}
