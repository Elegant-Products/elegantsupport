import { createOpenState } from "../lib/open-state";

/** Whether the command palette is open. The shortcut, the top-bar search field and the gallery open it. */
export const commandPalette = createOpenState();
