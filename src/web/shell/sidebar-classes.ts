import { cx } from "../lib/cx";

/** The looks the sidebar's rows share: its nav items, the setup link above them and the rows at the bottom. */

/** On the rail, an item stacks its icon over its title, centred, with 6px of padding each side so no title touches the edges. */
const railItemClasses = "rail:h-auto rail:flex-col rail:gap-1 rail:px-1.5 rail:py-2 rail:text-[11px] rail:leading-tight";

/** The item's title: beside the icon full width; under it on the rail, wrapping within the item's padding (never cut short). */
export const itemTitleClasses = "min-w-0 flex-1 truncate rail:w-full rail:flex-none rail:text-center rail:break-words rail:whitespace-normal";

export function navItemClasses(isActive: boolean): string {
  return cx(
    "relative flex h-9 shrink-0 items-center gap-2.5 rounded-md px-2.5 text-[13px] font-medium transition-colors max-md:h-10",
    railItemClasses,
    isActive ? "bg-side-active text-white" : "text-side-text hover:bg-side-hover",
  );
}

/** The rows at the bottom of the sidebar share one look. */
export function footerRowClasses(isActive: boolean): string {
  return cx(
    "relative flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-xs transition-colors max-md:h-10",
    railItemClasses,
    isActive ? "bg-side-active text-white" : "text-side-muted hover:bg-side-hover",
  );
}
