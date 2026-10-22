/** Moving keyboard focus inside the widget, for its steps and for widget.js's focus trap. */

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled])';
const FIELD = 'input:not([type="hidden"]):not([tabindex="-1"]), textarea';

function isShown(element: HTMLElement): boolean {
  return element.getClientRects().length > 0;
}

/** What Tab can reach right now: shown and not taken out of the tab order. */
export function tabbableIn(container: HTMLElement): HTMLElement[] {
  const tabbable: HTMLElement[] = [];
  for (const element of container.querySelectorAll<HTMLElement>(FOCUSABLE)) {
    if (isShown(element) && element.tabIndex >= 0) {
      tabbable.push(element);
    }
  }
  return tabbable;
}

/** The first field, like the question box or the contact form's first input; the first button or link when there's none. */
export function focusStart(container: HTMLElement) {
  for (const field of container.querySelectorAll<HTMLElement>(FIELD)) {
    if (isShown(field)) {
      field.focus();
      return;
    }
  }
  tabbableIn(container)[0]?.focus();
}
