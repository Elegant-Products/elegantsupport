/**
 * A small control that keeps its look but still needs a 40px tap target on
 * phones gets an invisible ::before that reaches past it. The control must be
 * `relative`.
 */

/** For a short, wide control like a pill, a toast's action or a text link: 8px more above and below. */
export const phoneTapHeight = "max-sm:before:absolute max-sm:before:inset-x-0 max-sm:before:-inset-y-2";

/** For a tiny icon button, like a tag's remove ×: 12px more on every side. */
export const phoneTapSquare = "max-sm:before:absolute max-sm:before:-inset-3";
