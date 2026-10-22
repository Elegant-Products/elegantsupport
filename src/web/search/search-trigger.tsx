import { useTranslation } from "react-i18next";
import { Search } from "lucide-react";
import { borderFor, controlBase } from "../components/field-classes";
import { IconButton } from "../components/button";
import { Keys } from "../components/keys";
import { cx } from "../lib/cx";
import { ShortcutHint } from "../shortcuts/shortcut-hint";
import { useShortcutBindings } from "../shortcuts/use-shortcut-bindings";
import { commandPalette } from "./palette-state";

/**
 * The top bar's search: a field that opens the command palette and shows the
 * agent's current search shortcut. In a narrow top bar (its size container)
 * it is an icon button that opens the same palette.
 */
export function SearchTrigger() {
  const { t } = useTranslation("search");

  return (
    <>
      <SearchField />
      <IconButton label={t("trigger")} size="small" aria-haspopup="dialog" className="@2xl:hidden" onClick={commandPalette.open}>
        <Search className="size-4" aria-hidden="true" />
        <ShortcutHint actionId="global.search" />
      </IconButton>
    </>
  );
}

function SearchField() {
  const { t } = useTranslation("search");
  const { bindings } = useShortcutBindings();
  const combo = bindings["global.search"];

  return (
    <button
      type="button"
      onClick={commandPalette.open}
      aria-haspopup="dialog"
      className={cx(
        controlBase,
        borderFor(false),
        "relative flex h-control-sm w-full max-w-md min-w-0 items-center gap-2 pr-1.5 pl-3 text-left text-[13px] @max-2xl:hidden",
      )}
    >
      <Search className="size-4 shrink-0 text-muted" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate text-faint">{t("trigger")}</span>
      {combo ? <Keys combo={combo} className="shrink-0" /> : null}
      <ShortcutHint actionId="global.search" />
    </button>
  );
}
