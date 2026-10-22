import { useEffect, type RefObject } from "react";
import { focusStart, tabbableIn } from "../focus";

/**
 * Keyboard focus inside the open widget: opening it moves focus into the panel,
 * Tab and Shift+Tab go round the panel and the launcher instead of leaving for
 * the page, and Escape closes it. Inside the shadow root the page's
 * document.activeElement is only the widget's host element, so the widget asks
 * its own root what has focus.
 */

function activeElementIn(container: HTMLElement): Element | null {
  const root = container.getRootNode() as Document | ShadowRoot;
  return root.activeElement;
}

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
        onEscape();
        return;
      }
      if (event.key === "Tab") {
        wrapTab(event, widget);
      }
    }
    function onPageKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && focusIsNowhere()) {
        onEscape();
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
