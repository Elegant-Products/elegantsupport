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

/** Inside a shadow root the page's document.activeElement is only the widget's host, so this asks the root the container is in. */
export function activeElementIn(container: HTMLElement): Element | null {
  const root = container.getRootNode() as Document | ShadowRoot;
  return root.activeElement;
}

/** Focus is on something in here the customer can see, so there's no need to move it. */
export function hasShownFocus(container: HTMLElement): boolean {
  const active = activeElementIn(container);
  return active instanceof HTMLElement && container.contains(active) && isShown(active);
}

/** The first button or link, for a list, where jumping to a field would open a phone's keyboard. */
export function focusFirstButton(container: HTMLElement) {
  tabbableIn(container)[0]?.focus();
}

/** The first field, like the question box or the contact form's first input; the first button or link when there's none. */
export function focusStart(container: HTMLElement) {
  for (const field of container.querySelectorAll<HTMLElement>(FIELD)) {
    if (isShown(field)) {
      field.focus();
      return;
    }
  }
  focusFirstButton(container);
}
