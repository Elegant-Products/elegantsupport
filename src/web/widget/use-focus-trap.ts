import { useEffect, useRef, type RefObject } from "react";
import { activeElementIn, focusStart, tabbableIn } from "./focus";

/**
 * Keyboard focus inside the open widget: opening it moves focus into the panel,
 * Tab and Shift+Tab go round the panel and the launcher instead of leaving for
 * the page, and Escape leaves it.
 */

/** Tab from the last element goes back to the first, Shift+Tab from the first to the last. */
function wrapTab(event: KeyboardEvent, container: HTMLElement) {
  const tabbable = tabbableIn(container);
  const first = tabbable[0];
  const last = tabbable[tabbable.length - 1];
  if (!first || !last) {
    return;
  }
  const active = activeElementIn(container);
  if (event.shiftKey && active === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}

/**
 * Focus is on nothing in particular: the customer clicked the panel's text, so
 * the page's body has it. Escape then still closes the widget; anywhere else on
 * the page it belongs to the page.
 */
function focusIsNowhere(): boolean {
  return document.activeElement === null || document.activeElement === document.body;
}

interface FocusTrapOptions {
  /** The panel, then the launcher. */
  containerRef: RefObject<HTMLElement | null>;
  open: boolean;
  onEscape: () => void;
}

export function useFocusTrap({ containerRef, open, onEscape }: FocusTrapOptions) {
  // The listeners are added once per opening; what Escape does can change in between.
  const latestOnEscape = useRef(onEscape);
  latestOnEscape.current = onEscape;

  useEffect(() => {
    const container = containerRef.current;
    if (!open || !container) {
      return;
    }
    const widget = container;
    focusStart(widget);

    function onWidgetKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        latestOnEscape.current();
        return;
      }
      if (event.key === "Tab") {
        wrapTab(event, widget);
      }
    }
    function onPageKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && focusIsNowhere()) {
        latestOnEscape.current();
      }
    }
    widget.addEventListener("keydown", onWidgetKeyDown);
    document.addEventListener("keydown", onPageKeyDown);
    return () => {
      widget.removeEventListener("keydown", onWidgetKeyDown);
      document.removeEventListener("keydown", onPageKeyDown);
    };
  }, [open]);
}
