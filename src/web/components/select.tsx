import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { cx } from "../lib/cx";
import { borderFor, controlBase, describedBy, FieldShell } from "./fields";

/**
 * Dropdowns: Select picks one option, MultiSelect picks any number.
 * - Options can carry an icon and a one-line description.
 * - A search box appears once there are 5 or more options (or force it with `searchable`).
 * - Keyboard: arrows move, Enter picks, Esc closes, typing a letter jumps to it.
 * - The menu opens in the browser's top layer, so dialogs and scroll areas never clip it.
 */

export interface SelectOption<Value extends string = string> {
  value: Value;
  label: string;
  icon?: ReactNode;
  description?: string;
  disabled?: boolean;
}

/** Search turns on by itself at this many options. */
const SEARCH_THRESHOLD = 5;

interface SharedProps<Value extends string> {
  options: SelectOption<Value>[];
  label?: string;
  /** For dropdowns without a visible label, e.g. in a toolbar. */
  "aria-label"?: string;
  placeholder?: string;
  hint?: ReactNode;
  error?: string | null;
  required?: boolean;
  disabled?: boolean;
  /** 32px tall, for toolbars, filter bars and table rows. */
  compact?: boolean;
  id?: string;
  labelAside?: ReactNode;
  fieldClassName?: string;
  /** Called when the dropdown closes, for "check this field on leave". */
  onBlur?: () => void;
  /** Overrides the automatic choice (search at 5+ options). */
  searchable?: boolean;
}

interface SelectProps<Value extends string> extends SharedProps<Value> {
  value: Value | null;
  onChange: (value: Value) => void;
}

interface MultiSelectProps<Value extends string> extends SharedProps<Value> {
  values: Value[];
  onChange: (values: Value[]) => void;
}

export function Select<Value extends string>(props: SelectProps<Value>) {
  const { value, onChange, options } = props;
  const selected = options.find((option) => option.value === value) ?? null;

  return (
    <Dropdown
      shared={props}
      isSelected={(option) => option.value === value}
      onPick={(option, close) => {
        onChange(option.value);
        close();
      }}
      trigger={<SingleValue option={selected} placeholder={props.placeholder} />}
    />
  );
}

export function MultiSelect<Value extends string>(props: MultiSelectProps<Value>) {
  const { values, onChange, options } = props;
  const selectedOptions = options.filter((option) => values.includes(option.value));

  function toggle(option: SelectOption<Value>) {
    if (values.includes(option.value)) {
      onChange(values.filter((value) => value !== option.value));
      return;
    }
    onChange([...values, option.value]);
  }

  return (
    <Dropdown
      shared={props}
      multiple
      isSelected={(option) => values.includes(option.value)}
      onPick={(option) => toggle(option)}
      onClear={values.length > 0 ? () => onChange([]) : undefined}
      selectedCount={values.length}
      trigger={<MultiValue options={selectedOptions} placeholder={props.placeholder} compact={props.compact} />}
    />
  );
}

// ---------- What the closed dropdown shows ----------

function SingleValue<Value extends string>({ option, placeholder }: { option: SelectOption<Value> | null; placeholder?: string }) {
  const { t } = useTranslation();
  if (!option) {
    return <span className="truncate text-faint">{placeholder ?? t("select.placeholder")}</span>;
  }
  return (
    <span className="flex min-w-0 items-center gap-2">
      {option.icon ? <span className="flex shrink-0 text-muted">{option.icon}</span> : null}
      <span className="truncate">{option.label}</span>
    </span>
  );
}

/** Up to two chips, then "+3 more". */
function MultiValue<Value extends string>({ options, placeholder, compact }: { options: SelectOption<Value>[]; placeholder?: string; compact?: boolean }) {
  const { t } = useTranslation();
  if (options.length === 0) {
    return <span className="truncate text-faint">{placeholder ?? t("select.placeholder")}</span>;
  }
  const shown = options.slice(0, 2);
  const hiddenCount = options.length - shown.length;
  return (
    <span className="flex min-w-0 items-center gap-1">
      {shown.map((option) => (
        <span
          key={option.value}
          className={cx("inline-flex max-w-40 items-center gap-1 rounded-full bg-sunken px-2 text-xs font-medium text-ink", compact ? "h-5" : "h-6")}
        >
          {option.icon ? <span className="flex shrink-0 text-muted">{option.icon}</span> : null}
          <span className="truncate">{option.label}</span>
        </span>
      ))}
      {hiddenCount > 0 ? <span className="shrink-0 text-xs text-muted">{t("select.more", { count: hiddenCount })}</span> : null}
    </span>
  );
}

// ---------- The shared dropdown ----------

interface DropdownProps<Value extends string> {
  shared: SharedProps<Value>;
  trigger: ReactNode;
  multiple?: boolean;
  isSelected: (option: SelectOption<Value>) => boolean;
  onPick: (option: SelectOption<Value>, close: () => void) => void;
  onClear?: () => void;
  selectedCount?: number;
}

function Dropdown<Value extends string>({ shared, trigger, multiple = false, isSelected, onPick, onClear, selectedCount = 0 }: DropdownProps<Value>) {
  const { t } = useTranslation();
  const { options, label, placeholder, hint, error, required, disabled = false, compact = false, labelAside, fieldClassName, onBlur } = shared;
  const generatedId = useId();
  const triggerId = shared.id ?? generatedId;
  const listId = `${triggerId}-list`;

  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const searchable = shared.searchable ?? options.length >= SEARCH_THRESHOLD;
  const visibleOptions = filterOptions(options, query);
  const activeOption = visibleOptions[activeIndex];

  function openMenu() {
    if (disabled) {
      return;
    }
    const selectedIndex = visibleOptions.findIndex((option) => isSelected(option));
    setActiveIndex(Math.max(0, selectedIndex));
    setOpen(true);
  }

  function closeMenu(returnFocus = true) {
    setOpen(false);
    setQuery("");
    if (returnFocus) {
      triggerRef.current?.focus();
    }
    onBlur?.();
  }

  function pick(option: SelectOption<Value> | undefined) {
    if (!option || option.disabled) {
      return;
    }
    onPick(option, () => closeMenu());
  }

  function moveActive(step: number) {
    const count = visibleOptions.length;
    if (count === 0) {
      return;
    }
    let next = activeIndex;
    // Skip disabled options, but never loop forever.
    for (let tries = 0; tries < count; tries += 1) {
      next = (next + step + count) % count;
      if (!visibleOptions[next].disabled) {
        break;
      }
    }
    setActiveIndex(next);
  }

  function jumpToLetter(letter: string) {
    const lower = letter.toLowerCase();
    const start = activeIndex + 1;
    for (let offset = 0; offset < visibleOptions.length; offset += 1) {
      const index = (start + offset) % visibleOptions.length;
      if (visibleOptions[index].label.toLowerCase().startsWith(lower)) {
        setActiveIndex(index);
        return;
      }
    }
  }

  function onMenuKeyDown(event: KeyboardEvent) {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        moveActive(1);
        return;
      case "ArrowUp":
        event.preventDefault();
        moveActive(-1);
        return;
      case "Home":
        event.preventDefault();
        setActiveIndex(0);
        return;
      case "End":
        event.preventDefault();
        setActiveIndex(Math.max(0, visibleOptions.length - 1));
        return;
      case "Enter":
        event.preventDefault();
        pick(activeOption);
        return;
      case "Escape":
        event.preventDefault();
        closeMenu();
        return;
      case "Tab":
        closeMenu(false);
        return;
    }
    if (!searchable && event.key.length === 1 && /\S/.test(event.key)) {
      jumpToLetter(event.key);
    }
  }

  function onTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const opensMenu = event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Enter" || event.key === " ";
    if (opensMenu && !open) {
      event.preventDefault();
      openMenu();
    }
  }

  // Focus the search box (or the list) once the menu is open.
  useEffect(() => {
    if (!open) {
      return;
    }
    if (searchable) {
      searchRef.current?.focus();
    } else {
      listRef.current?.focus();
    }
  }, [open, searchable]);

  // Keep the active option in view while moving with the keyboard.
  useEffect(() => {
    if (open && activeOption) {
      document.getElementById(optionId(listId, activeOption.value))?.scrollIntoView({ block: "nearest" });
    }
  }, [open, activeOption, listId]);

  return (
    <FieldShell id={triggerId} label={label} hint={hint} error={error} required={required} labelAside={labelAside} className={fieldClassName}>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={shared["aria-label"]}
        aria-invalid={error ? true : undefined}
        aria-required={required || undefined}
        aria-describedby={describedBy(triggerId, error, hint)}
        disabled={disabled}
        onClick={() => (open ? closeMenu() : openMenu())}
        onKeyDown={onTriggerKeyDown}
        onBlur={() => {
          if (!open) {
            onBlur?.();
          }
        }}
        className={cx(
          controlBase,
          borderFor(Boolean(error)),
          "flex cursor-pointer items-center justify-between gap-2 pr-2.5 pl-3 text-left",
          compact ? "h-control-sm text-[13px]" : "h-control text-sm",
          open && "border-brand-500 shadow-focus",
        )}
      >
        {trigger}
        <ChevronDown className={cx("size-4 shrink-0 text-muted transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>

      <Popover anchorRef={triggerRef} open={open} onDismiss={() => closeMenu(false)}>
        <div className="flex max-h-80 flex-col" onKeyDown={onMenuKeyDown}>
          {searchable ? (
            <div className="flex items-center gap-2 border-b border-line px-3">
              <Search className="size-4 shrink-0 text-muted" aria-hidden="true" />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActiveIndex(0);
                }}
                placeholder={t("select.search")}
                aria-label={t("select.search")}
                aria-controls={listId}
                aria-activedescendant={activeOption ? optionId(listId, activeOption.value) : undefined}
                className="h-10 w-full bg-transparent text-sm text-ink placeholder:text-faint focus:outline-none focus-visible:shadow-none"
              />
            </div>
          ) : null}

          <div
            ref={listRef}
            id={listId}
            role="listbox"
            aria-multiselectable={multiple || undefined}
            aria-label={label ?? shared["aria-label"] ?? placeholder}
            aria-activedescendant={!searchable && activeOption ? optionId(listId, activeOption.value) : undefined}
            tabIndex={searchable ? -1 : 0}
            className="min-h-0 flex-1 overflow-y-auto p-1 focus:outline-none"
          >
            {visibleOptions.length === 0 ? <p className="px-2.5 py-3 text-[13px] text-muted">{t("select.noMatches", { query })}</p> : null}
            {visibleOptions.map((option, index) => (
              <OptionRow
                key={option.value}
                id={optionId(listId, option.value)}
                option={option}
                multiple={multiple}
                selected={isSelected(option)}
                active={index === activeIndex}
                onHover={() => setActiveIndex(index)}
                onPick={() => pick(option)}
              />
            ))}
          </div>

          {multiple && onClear ? (
            <div className="flex items-center justify-between border-t border-line px-3 py-2 text-xs text-muted">
              <span>{t("select.selectedCount", { count: selectedCount })}</span>
              <button type="button" onClick={onClear} className="inline-flex items-center gap-1 font-medium text-brand-ink hover:underline">
                <X className="size-3" aria-hidden="true" />
                {t("select.clear")}
              </button>
            </div>
          ) : null}
        </div>
      </Popover>
    </FieldShell>
  );
}

function filterOptions<Value extends string>(options: SelectOption<Value>[], query: string): SelectOption<Value>[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") {
    return options;
  }
  return options.filter((option) => `${option.label} ${option.description ?? ""}`.toLowerCase().includes(needle));
}

function optionId(listId: string, value: string): string {
  return `${listId}-${value.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
}

interface OptionRowProps<Value extends string> {
  id: string;
  option: SelectOption<Value>;
  multiple: boolean;
  selected: boolean;
  active: boolean;
  onHover: () => void;
  onPick: () => void;
}

function OptionRow<Value extends string>({ id, option, multiple, selected, active, onHover, onPick }: OptionRowProps<Value>) {
  return (
    <div
      id={id}
      role="option"
      aria-selected={selected}
      aria-disabled={option.disabled || undefined}
      onMouseMove={onHover}
      // Keep focus in the search box or list while clicking.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onPick}
      className={cx(
        "flex min-h-9 cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px]",
        active && "bg-sunken",
        option.disabled && "cursor-not-allowed opacity-50",
      )}
    >
      {multiple ? <CheckboxMark checked={selected} /> : null}
      {option.icon ? <span className="flex shrink-0 text-muted">{option.icon}</span> : null}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={cx("truncate", selected ? "font-medium text-ink" : "text-text")}>{option.label}</span>
        {option.description ? <span className="truncate text-xs text-muted">{option.description}</span> : null}
      </span>
      {!multiple && selected ? <Check className="size-4 shrink-0 text-brand-ink" aria-hidden="true" /> : null}
    </div>
  );
}

function CheckboxMark({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        "flex size-4 shrink-0 items-center justify-center rounded border",
        checked ? "border-brand-500 bg-brand-500 text-white" : "border-line-strong bg-surface",
      )}
    >
      {checked ? <Check className="size-3" strokeWidth={3} /> : null}
    </span>
  );
}

// ---------- The floating menu ----------

interface PopoverProps {
  anchorRef: RefObject<HTMLElement | null>;
  open: boolean;
  onDismiss: () => void;
  children: ReactNode;
}

/**
 * A menu in the browser's top layer (the Popover API), placed under its
 * trigger, or above it when there isn't room below. Follows the trigger on
 * scroll and resize, and closes on an outside click.
 */
function Popover({ anchorRef, open, onDismiss, children }: PopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);
  // The latest dismiss handler, so the listeners below don't need re-adding on every render.
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  useLayoutEffect(() => {
    const popover = popoverRef.current;
    const anchor = anchorRef.current;
    if (!popover || !anchor) {
      return;
    }
    if (!open) {
      if (popover.matches(":popover-open")) {
        popover.hidePopover();
      }
      return;
    }

    if (!popover.matches(":popover-open")) {
      popover.showPopover();
    }
    const place = () => placeUnder(popover, anchor);
    place();

    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (!popover?.contains(target) && !anchor?.contains(target)) {
        dismissRef.current();
      }
    }

    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open, anchorRef]);

  return (
    <div
      ref={popoverRef}
      popover="manual"
      className="m-0 overflow-hidden rounded-control border border-line bg-surface p-0 text-text shadow-menu"
      style={{ position: "fixed", inset: "auto" }}
    >
      {open ? children : null}
    </div>
  );
}

const GAP = 4;
const VIEWPORT_MARGIN = 8;

function placeUnder(popover: HTMLElement, anchor: HTMLElement): void {
  const anchorBox = anchor.getBoundingClientRect();
  const width = Math.max(anchorBox.width, 220);
  popover.style.width = `${width}px`;

  const menuHeight = popover.offsetHeight;
  const spaceBelow = window.innerHeight - anchorBox.bottom - VIEWPORT_MARGIN;
  const opensAbove = menuHeight > spaceBelow && anchorBox.top > spaceBelow;
  const top = opensAbove ? anchorBox.top - menuHeight - GAP : anchorBox.bottom + GAP;
  const left = Math.min(anchorBox.left, window.innerWidth - width - VIEWPORT_MARGIN);

  popover.style.top = `${Math.max(VIEWPORT_MARGIN, top)}px`;
  popover.style.left = `${Math.max(VIEWPORT_MARGIN, left)}px`;
}
