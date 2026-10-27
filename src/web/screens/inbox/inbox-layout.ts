/**
 * How the inbox's panes share its width. The inbox page is a size container
 * named `inbox`, so the panes follow the room the page actually has (the
 * window minus the app sidebar), not the window:
 *
 * - Narrower than 48rem: one pane at a time, the ticket list or the open
 *   conversation. The top bar's Back returns from a conversation to the list.
 * - From 48rem: the list (320px) beside the conversation, which keeps at
 *   least 448px.
 * - From 66.5rem: a wider list (360px) and the conversation sidebar. 66.5rem
 *   is the inbox's width in a 1280px window with the full app sidebar.
 */

export const inboxContainer = "@container/inbox";

/** For the list while a ticket is open, and the "pick a ticket" placeholder. */
export const hiddenInOnePane = "@max-3xl/inbox:hidden";

/** For what stands in for a wide-screen pane that one-pane layouts hide, like the setup checklist link above the list. */
export const shownOnlyInOnePane = "@min-3xl/inbox:hidden";

export const listWidth = "w-[320px] @max-3xl/inbox:w-full @min-[66.5rem]/inbox:w-[360px]";

/** The conversation sidebar. */
export const shownWhenWide = "hidden @min-[66.5rem]/inbox:flex";

/** The Details button and the properties card it opens, which stand in for the conversation sidebar. */
export const hiddenWhenWide = "@min-[66.5rem]/inbox:hidden";
