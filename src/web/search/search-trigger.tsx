import { useTranslation } from "react-i18next";
import { Search } from "lucide-react";
import { borderFor, controlBase } from "../components/fields";
import { Keys } from "../components/keys";
import { cx } from "../lib/cx";
import { ShortcutHint } from "../shortcuts/shortcut-hint";
import { useShortcutBindings } from "../shortcuts/use-shortcut-bindings";
import { commandPalette } from "./palette-state";

/** Looks like the top bar's search field; opens the command palette. Shows the agent's current search shortcut. */
export function SearchTrigger() {
  const { t } = useTranslation("search");
  const { bindings } = useShortcutBindings();
  const combo = bindings["global.search"];

  return (
    <button
      type="button"
      onClick={commandPalette.open}
      aria-haspopup="dialog"
      className={cx(controlBase, borderFor(false), "relative flex h-control-sm w-full max-w-md min-w-0 items-center gap-2 pr-1.5 pl-3 text-left text-[13px]")}
    >
      <Search className="size-4 shrink-0 text-muted" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate text-faint">{t("trigger")}</span>
      {combo ? <Keys combo={combo} className="shrink-0 max-sm:hidden" /> : null}
      <ShortcutHint actionId="global.search" />
    </button>
  );
}
