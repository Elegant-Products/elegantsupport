import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";

interface PopoverProps {
  anchorRef: RefObject<HTMLElement | null>;
  open: boolean;
  onDismiss: () => void;
  children: ReactNode;
}

/**
 * A floating panel in the browser's top layer (the Popover API), placed under
 * its anchor, or above it when there isn't room below. Follows the anchor on
 * scroll and resize, and calls onDismiss on a click outside both. Dialogs and
 * scroll areas never clip it.
 */
export function Popover({ anchorRef, open, onDismiss, children }: PopoverProps) {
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
    const place = () => placeUnder(popover, anchor);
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
  }, [open, anchorRef]);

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
/** The panel never comes closer than this to the window's edges. */
const VIEWPORT_MARGIN = 8;
/** The panel is at least this wide, even under a narrow anchor. */
const MIN_WIDTH = 220;

function placeUnder(popover: HTMLElement, anchor: HTMLElement): void {
  const anchorBox = anchor.getBoundingClientRect();
  const width = Math.max(anchorBox.width, MIN_WIDTH);
  popover.style.width = `${width}px`;

  const panelHeight = popover.offsetHeight;
  const spaceBelow = window.innerHeight - anchorBox.bottom - VIEWPORT_MARGIN;
  const opensAbove = panelHeight > spaceBelow && anchorBox.top > spaceBelow;
  const top = opensAbove ? anchorBox.top - panelHeight - GAP : anchorBox.bottom + GAP;
  const left = Math.min(anchorBox.left, window.innerWidth - width - VIEWPORT_MARGIN);

  popover.style.top = `${Math.max(VIEWPORT_MARGIN, top)}px`;
  popover.style.left = `${Math.max(VIEWPORT_MARGIN, left)}px`;
}
