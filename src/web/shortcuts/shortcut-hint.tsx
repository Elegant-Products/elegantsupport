import { shiftOverlayKey } from "./combo";
import { formatKey } from "./format";
import { useShiftOverlay } from "./overlay";
import { useShortcutBindings } from "./use-shortcut-bindings";

/**
 * A keycap at the top-right of its host while the agent holds Shift, showing
 * the letter of the action's current Shift+letter shortcut. The host needs
 * `position: relative`. Shows nothing when the action isn't on a Shift+key
 * combo, and never on narrow screens.
 */
export function ShortcutHint({ actionId, forceVisible = false }: { actionId: string; forceVisible?: boolean }) {
  const revealing = useShiftOverlay();
  const { bindings } = useShortcutBindings();
  const key = shiftOverlayKey(bindings[actionId]);

  if (key === null) {
    return null;
  }
  if (!revealing && !forceVisible) {
    return null;
  }
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -top-1.5 -right-1.5 z-10 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded border border-line-strong bg-surface px-1 font-sans text-[11px] leading-none font-semibold text-ink shadow-menu max-md:hidden"
    >
      {formatKey(key)}
    </span>
  );
}
