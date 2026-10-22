import { Outlet } from "react-router";
import { CommandPalette } from "../search/command-palette";
import { GlobalShortcuts } from "../shortcuts/global-shortcuts";
import { ShortcutsModal } from "../shortcuts/shortcuts-modal";
import { useRecordAppHistory } from "./app-history";
import { LiveUpdates } from "./live-updates";
import { Sidebar } from "./sidebar";
import { TopBar } from "./top-bar";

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
