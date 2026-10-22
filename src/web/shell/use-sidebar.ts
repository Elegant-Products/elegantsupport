import { useEffect } from "react";
import { useChangePreferences, usePreferences } from "../api/queries";
import { readStored, writeStored } from "../lib/storage";

/**
 * Whether the signed-in agent keeps the main sidebar collapsed to an icon
 * rail, and a way to switch. The choice is one of their preferences, like
 * their colours and shortcuts.
 *
 * It is also kept in this browser, so the sidebar has the right width
 * before the preferences load and doesn't jump on page load.
 */

const STORAGE_KEY = "es-sidebar-collapsed";

function rememberedCollapsed(): boolean {
  return readStored(STORAGE_KEY) === "true";
}

export function useSidebarCollapsed() {
  const preferences = usePreferences();
  const { change } = useChangePreferences();
  const saved = preferences.data?.sidebarCollapsed;

  // Saved preferences win over what this browser remembered.
  useEffect(() => {
    if (saved !== undefined) {
      writeStored(STORAGE_KEY, String(saved));
    }
  }, [saved]);

  let collapsed = rememberedCollapsed();
  if (saved !== undefined) {
    collapsed = saved;
  }

  function toggle() {
    if (!preferences.data) {
      return;
    }
    change({ sidebarCollapsed: !preferences.data.sidebarCollapsed });
  }

  return { collapsed, toggle };
}
