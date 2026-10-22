/**
 * The widget's stylesheet is Tailwind's output, written for a whole page. Inside
 * a shadow root three things need changing, so the customer's site can't change
 * the widget and the widget can't change the site:
 *
 * 1. `:root` matches nothing in a shadow root: the tokens move to `:host`.
 * 2. rem follows the site's own font size (some sites set 10px): sizes become px.
 * 3. Browsers ignore @property in a shadow root, so Tailwind's --tw-* variables
 *    would have no starting value (and shadows, rings and transforms would break):
 *    each one gets its initial value on every element, in the lowest layer.
 */

const ROOT_SELECTOR = /:root\b/g;
const REM_LENGTH = /(-?\d*\.?\d+)rem\b/g;
const PROPERTY_RULE = /@property\s+(--[\w-]+)\s*\{([^}]*)\}/g;
const INITIAL_VALUE = /initial-value:\s*([^;]+)/;
const ROOT_FONT_SIZE_PX = 16;

function remToPx(_match: string, amount: string): string {
  const pixels = Number.parseFloat(amount) * ROOT_FONT_SIZE_PX;
  return `${pixels}px`;
}

/** "--tw-shadow:0 0 #0000;" for each @property that has an initial value. */
function initialValues(css: string): string {
  let declarations = "";
  for (const match of css.matchAll(PROPERTY_RULE)) {
    const initialValue = INITIAL_VALUE.exec(match[2]);
    if (initialValue) {
      declarations += `${match[1]}:${initialValue[1].trim()};`;
    }
  }
  return declarations;
}

export function shadowRootStyles(css: string): string {
  const scoped = css.replace(ROOT_SELECTOR, ":host").replace(REM_LENGTH, remToPx);
  const fallbacks = `@layer properties{:host,*,::before,::after,::backdrop{${initialValues(scoped)}}}`;
  return scoped + fallbacks;
}
