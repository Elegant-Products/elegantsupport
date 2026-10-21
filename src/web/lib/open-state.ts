import { useSyncExternalStore } from "react";

/**
 * An open/closed flag that any part of the app can flip, for app-wide
 * overlays like the command palette, the shortcuts list and the Shift
 * overlay. Components read it with `useIsOpen()`.
 */
export interface OpenState {
  open: () => void;
  close: () => void;
  toggle: () => void;
  isOpen: () => boolean;
  useIsOpen: () => boolean;
}

export function createOpenState(): OpenState {
  let value = false;
  const listeners = new Set<() => void>();

  function set(next: boolean) {
    if (value === next) {
      return;
    }
    value = next;
    for (const listener of listeners) {
      listener();
    }
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  return {
    open: () => set(true),
    close: () => set(false),
    toggle: () => set(!value),
    isOpen: () => value,
    useIsOpen: () => useSyncExternalStore(subscribe, () => value),
  };
}
