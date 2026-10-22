import { useEffect } from "react";
import { useNavigate } from "react-router";
import { getShortcutActions } from "../extensions";
import { commandPalette } from "../search/palette-state";
import { useAppearance } from "../theme/use-appearance";
import { useAvailability } from "../shell/availability";
import { useSidebarCollapsed } from "../shell/use-sidebar";
import { setActiveBindings, startShortcutDispatcher } from "./dispatcher";
import { useShortcut, registerShortcutHandler } from "./handlers";
import { startShiftOverlay } from "./overlay";
import { shortcutsReference } from "./shortcuts-modal";
import { useShortcutBindings } from "./use-shortcut-bindings";

/**
 * Turns shortcuts on for the signed-in app: starts the key listener and the
 * Shift overlay, keeps the listener on the agent's current bindings, and
 * handles the app-wide actions. Screen-specific actions (the ticket ones)
 * are handled by their screens with useShortcut.
 */
export function GlobalShortcuts() {
  const navigate = useNavigate();
  const { bindings } = useShortcutBindings();
  const { toggleScheme } = useAppearance();
  const { toggle: toggleAvailability } = useAvailability();
  const { toggle: toggleSidebar } = useSidebarCollapsed();

  useEffect(() => startShortcutDispatcher(), []);
  useEffect(() => startShiftOverlay(), []);

  useEffect(() => {
    setActiveBindings(bindings);
  });

  useShortcut("global.search", commandPalette.toggle);
  useShortcut("global.shortcuts", openShortcutsList);
  useShortcut("global.toggleTheme", toggleScheme);
  useShortcut("global.toggleAvailability", toggleAvailability);
  useShortcut("global.toggleSidebar", toggleSidebar);

  // Actions that only open a page, including ones extensions register.
  useEffect(() => {
    const cleanups: Array<() => void> = [];
    for (const action of getShortcutActions()) {
      const path = action.path;
      if (path) {
        cleanups.push(registerShortcutHandler(action.id, () => navigate(path)));
      }
    }
    return () => {
      for (const cleanup of cleanups) {
        cleanup();
      }
    };
  }, [navigate]);

  return null;
}

function openShortcutsList() {
  commandPalette.close();
  shortcutsReference.open();
}
