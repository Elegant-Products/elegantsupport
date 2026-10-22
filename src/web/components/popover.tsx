import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";

interface PopoverProps {
  anchorRef: RefObject<HTMLElement | null>;
  open: boolean;
  onDismiss: () => void;
  children: ReactNode;
  /** How wide the panel wants to be. It is never narrower than its anchor, nor wider than the window. */
  width?: number;
}

/**
 * A floating panel in the browser's top layer (the Popover API), placed under
 * its anchor, or above it when there isn't room below. Follows the anchor on
 * scroll and resize, and calls onDismiss on a click outside both. Dialogs and
 * scroll areas never clip it.
 */
export function Popover({ anchorRef, open, onDismiss, children, width = MIN_WIDTH }: PopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);
  // The latest dismiss handler, so the listeners below don't need re-adding on every render.
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  useLayoutEffect(() => {
    const popover = popoverRef.current;
    const anchor = anchorRef.current;
    if (!popover || !anchor) {
      return;
    }
    if (!open) {
      if (popover.matches(":popover-open")) {
        popover.hidePopover();
      }
      return;
    }

    if (!popover.matches(":popover-open")) {
      popover.showPopover();
    }
    const place = () => placeUnder(popover, anchor, width);
    place();

    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (!popover?.contains(target) && !anchor?.contains(target)) {
        dismissRef.current();
      }
    }

    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open, anchorRef, width]);

  return (
    <div
      ref={popoverRef}
      popover="manual"
      className="m-0 overflow-hidden rounded-control border border-line bg-surface p-0 text-text shadow-menu"
      style={{ position: "fixed", inset: "auto" }}
    >
      {open ? children : null}
    </div>
  );
}

/** Space between the anchor and the panel. */
const GAP = 4;
/** The panel never comes closer than this to the window's edges: the app's 16px phone gutter. */
const SCREEN_GUTTER = 16;
/** The panel is at least this wide, even under a narrow anchor, unless it asks for more. */
const MIN_WIDTH = 220;

function placeUnder(popover: HTMLElement, anchor: HTMLElement, requestedWidth: number): void {
  const anchorBox = anchor.getBoundingClientRect();
  const widest = window.innerWidth - 2 * SCREEN_GUTTER;
  const width = Math.min(Math.max(anchorBox.width, requestedWidth), widest);
  popover.style.width = `${width}px`;

  const panelHeight = popover.offsetHeight;
  const spaceBelow = window.innerHeight - anchorBox.bottom - SCREEN_GUTTER;
  const opensAbove = panelHeight > spaceBelow && anchorBox.top > spaceBelow;
  const top = opensAbove ? anchorBox.top - panelHeight - GAP : anchorBox.bottom + GAP;
  const left = Math.min(anchorBox.left, window.innerWidth - width - SCREEN_GUTTER);

  popover.style.top = `${Math.max(SCREEN_GUTTER, top)}px`;
  popover.style.left = `${Math.max(SCREEN_GUTTER, left)}px`;
}
