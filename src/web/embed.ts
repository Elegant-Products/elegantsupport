import { usesMockApi } from "./api/mode";
import { commandPalette } from "./search/palette-state";

/**
 * The marketing site's live frames (elegantsupport.ai) show one working part of the demo, not
 * the whole dashboard. ?embed=page shows a page without the sidebar, the top bar and the section
 * menus of Settings, People and Trash. ?embed=palette does the same with the command palette open.
 * The demo's widget preview has a page of its own, /embed/widget (app.tsx).
 *
 * Only the demo (the mock) honours it. It's read once, when the dashboard loads, so it holds as
 * the visitor moves around inside the frame.
 */

type EmbedMode = "page" | "palette";

function embedModeFromAddress(): EmbedMode | null {
  if (!usesMockApi) {
    return null;
  }
  const asked = new URLSearchParams(window.location.search).get("embed");
  if (asked === "page" || asked === "palette") {
    return asked;
  }
  return null;
}

const embedMode = embedModeFromAddress();

/** True when the dashboard shows only the page, for a frame on the marketing site. */
export const showsOnlyThePage = embedMode !== null;

/** Opens the command palette when the frame asked for it. The shell calls it once, on arrival. */
export function openEmbeddedPalette(): void {
  if (embedMode === "palette") {
    commandPalette.open();
  }
}
