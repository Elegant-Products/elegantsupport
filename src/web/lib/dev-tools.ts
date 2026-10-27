/**
 * The developer pages (/dev/components, /dev/widget, /dev/account, /dev/outbox)
 * exist only under the dev server. A production build has no routes for them and
 * nothing links to them.
 */
export const devToolsAvailable = import.meta.env.DEV;
