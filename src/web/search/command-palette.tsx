import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { Search, SearchX } from "lucide-react";
import { Keys } from "../components/keys";
import { EmptyState, SectionError, Spinner } from "../components/states";
import { useToast } from "../components/toast";
import { insertIntoOpenReply } from "../screens/inbox/reply-insert";
import { runShortcutAction } from "../shortcuts/handlers";
import { flattenGroups, type PaletteItem } from "./palette-items";
import { optionId, PaletteList } from "./palette-list";
import { commandPalette } from "./palette-state";
import { rememberSearch } from "./recent-searches";
import { usePaletteResults } from "./use-palette-results";

/**
 * The command palette: search everything and jump anywhere. A <dialog>, so
 * the page behind is inert and shortcuts stay quiet while it's open. Escape,
 * a click outside or choosing a row closes it.
 */
export function CommandPalette() {
  const open = commandPalette.useIsOpen();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (open && !dialog.open) {
      dialog.showModal();
    }
    if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      onClose={commandPalette.close}
      onCancel={(event) => {
        event.preventDefault();
        commandPalette.close();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) {
          commandPalette.close();
        }
      }}
      className="mx-auto mt-[10vh] mb-auto w-[min(600px,calc(100vw-32px))] overflow-hidden rounded-panel border border-line bg-surface p-0 text-text shadow-modal backdrop:bg-backdrop"
    >
      {open ? <PalettePanel /> : null}
    </dialog>
  );
}

function PalettePanel() {
  const { t } = useTranslation("search");
  const navigate = useNavigate();
  const { showToast } = useToast();
  const listboxId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const results = usePaletteResults(query);
  const items = flattenGroups(results.groups);
  const active = Math.min(activeIndex, items.length - 1);
  const activeOptionId = active >= 0 ? optionId(listboxId, active) : undefined;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (activeOptionId) {
      document.getElementById(activeOptionId)?.scrollIntoView({ block: "nearest" });
    }
  }, [activeOptionId]);

  function changeQuery(next: string) {
    setQuery(next);
    setActiveIndex(0);
  }

  async function applySavedReply(name: string, body: string) {
    if (insertIntoOpenReply(body)) {
      showToast(t("savedReply.inserted", { name }));
      return;
    }
    try {
      await navigator.clipboard.writeText(body);
      showToast(t("savedReply.copied", { name }));
    } catch {
      showToast(t("savedReply.copyFailed"), "info");
    }
  }

  function choose(item: PaletteItem) {
    const choice = item.choice;
    if (choice.kind === "recentSearch") {
      changeQuery(choice.query);
      inputRef.current?.focus();
      return;
    }
    rememberSearch(query);
    commandPalette.close();
    if (choice.kind === "navigate") {
      navigate(choice.path);
    }
    if (choice.kind === "shortcut") {
      runShortcutAction(choice.actionId);
    }
    if (choice.kind === "savedReply") {
      void applySavedReply(choice.name, choice.body);
    }
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const count = items.length;
    if (count === 0) {
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((active + 1) % count);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((active - 1 + count) % count);
    } else if (event.key === "Home") {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setActiveIndex(count - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(items[active]);
    }
  }

  return (
    <div ref={panelRef} className="flex flex-col" onKeyDown={(event) => keepTabInside(event, panelRef.current)}>
      <div className="flex items-center gap-3 border-b border-line px-4 focus-within:border-brand-500">
        <Search className="size-4 shrink-0 text-muted" aria-hidden="true" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={listboxId}
          aria-activedescendant={activeOptionId}
          aria-autocomplete="list"
          aria-label={t("label")}
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => changeQuery(event.target.value)}
          onKeyDown={onInputKeyDown}
          placeholder={t("placeholder")}
          className="h-12 min-w-0 flex-1 bg-transparent text-[15px] text-ink placeholder:text-faint focus:outline-none focus-visible:shadow-none"
        />
        {results.searching ? <Spinner size={16} className="shrink-0 text-muted" /> : null}
      </div>

      <div className="max-h-[60vh] overflow-y-auto">
        {results.showHint ? <p className="px-4 pt-4 text-[13px] text-muted">{t("emptyHint")}</p> : null}
        {results.failed ? <SectionError what={t("results")} onRetry={results.retry} retrying={results.retrying} className="m-3" /> : null}
        {results.noResults ? (
          <EmptyState icon={<SearchX className="size-5" />} title={t("noResults.title", { query: query.trim() })} body={t("noResults.body")} className="py-8" />
        ) : null}
        <PaletteList
          listboxId={listboxId}
          groups={results.groups}
          activeIndex={active}
          query={query}
          onHover={setActiveIndex}
          onChoose={choose}
          refocusSearch={() => inputRef.current?.focus()}
        />
      </div>

      <PaletteFooter />
    </div>
  );
}

function PaletteFooter() {
  const { t } = useTranslation("search");
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-paper px-4 py-2 text-xs text-muted">
      <span className="inline-flex items-center gap-1.5">
        <Keys combo="escape" />
        {t("footer.close")}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Keys combo="arrowup" />
        <Keys combo="arrowdown" />
        {t("footer.navigate")}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Keys combo="enter" />
        {t("footer.open")}
      </span>
    </div>
  );
}

/** Tab and Shift+Tab cycle through the panel's own controls instead of leaving it. */
function keepTabInside(event: KeyboardEvent<HTMLDivElement>, panel: HTMLDivElement | null) {
  if (event.key !== "Tab" || !panel) {
    return;
  }
  const focusables = Array.from(panel.querySelectorAll<HTMLElement>("input, button:not(:disabled)"));
  if (focusables.length === 0) {
    return;
  }
  event.preventDefault();
  const current = focusables.indexOf(document.activeElement as HTMLElement);
  const step = event.shiftKey ? -1 : 1;
  const next = focusables[(current + step + focusables.length) % focusables.length];
  next.focus();
}
