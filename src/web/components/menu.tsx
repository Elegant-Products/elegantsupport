import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { cx } from "../lib/cx";

/**
 * A dropdown anchored to its trigger: assign, change status, add a tag.
 * Closes on outside click, Escape, or picking an item. Arrow keys move
 * between items. It never runs off the screen: it opens above the trigger
 * when there isn't room below, is at most the window's width less a 16px
 * gutter each side, and slides back in when its alignment would push it past
 * an edge.
 */

/** The menu never comes closer than this to the window's edges: the app's 16px phone gutter. */
const SCREEN_GUTTER = 16;

/** Opens above the trigger when it doesn't fit below and there is more room above, like Popover. */
function opensAbove(trigger: HTMLElement, menuHeight: number): boolean {
  const box = trigger.getBoundingClientRect();
  const spaceBelow = window.innerHeight - box.bottom - SCREEN_GUTTER;
  return menuHeight > spaceBelow && box.top > spaceBelow;
}

/** How far to slide the menu sideways so it stays inside the gutters. */
function shiftIntoScreen(menu: HTMLElement): number {
  const box = menu.getBoundingClientRect();
  if (box.left < SCREEN_GUTTER) {
    return SCREEN_GUTTER - box.left;
  }
  const rightEdge = window.innerWidth - SCREEN_GUTTER;
  if (box.right > rightEdge) {
    return rightEdge - box.right;
  }
  return 0;
}

/**
 * Opens on the current choice when the menu has one (the workspace you're in,
 * the ticket's status), so the focus highlight sits on the ticked item.
 * Otherwise on the first item.
 */
function itemToFocusOnOpen(wrapper: HTMLElement | null): HTMLElement | null {
  if (!wrapper) {
    return null;
  }
  const checkedItem = wrapper.querySelector<HTMLElement>("[role='menuitemradio'][aria-checked='true']");
  if (checkedItem) {
    return checkedItem;
  }
  return wrapper.querySelector<HTMLElement>("[role^='menuitem']");
}

interface MenuProps {
  /** Renders the trigger. Spread the props onto a Button or IconButton. */
  trigger: (props: { onClick: () => void; "aria-haspopup": "menu"; "aria-expanded": boolean; "aria-controls": string }) => ReactNode;
  children: ReactNode;
  align?: "start" | "end";
  width?: number;
}

export function Menu({ trigger, children, align = "start", width = 220 }: MenuProps) {
  const [open, setOpen] = useState(false);
  const [above, setAbove] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useLayoutEffect(() => {
    const menu = menuRef.current;
    const wrapper = wrapperRef.current;
    if (!open || !menu || !wrapper) {
      return;
    }
    setAbove(opensAbove(wrapper, menu.offsetHeight));
    // Measured from its natural place, without the last shift.
    menu.style.translate = "";
    menu.style.translate = `${shiftIntoScreen(menu)}px 0`;
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }
    function onPointerDown(event: PointerEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    itemToFocusOnOpen(wrapperRef.current)?.focus();
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function moveFocus(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
      return;
    }
    event.preventDefault();
    const items = Array.from(wrapperRef.current?.querySelectorAll<HTMLElement>("[role^='menuitem']") ?? []);
    const index = items.indexOf(document.activeElement as HTMLElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    const next = items[(index + step + items.length) % items.length];
    next?.focus();
  }

  return (
    <div ref={wrapperRef} className="relative inline-flex">
      {trigger({ onClick: () => setOpen((value) => !value), "aria-haspopup": "menu", "aria-expanded": open, "aria-controls": menuId })}
      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          onKeyDown={moveFocus}
          onClick={(event) => {
            const target = event.target as HTMLElement;
            if (target.closest("[data-close-menu]")) {
              setOpen(false);
            }
          }}
          style={{ width }}
          className={cx(
            "absolute z-40 flex max-h-80 max-w-[calc(100vw-2rem)] flex-col overflow-y-auto rounded-control border border-line bg-surface p-1 shadow-menu",
            above ? "bottom-full mb-1" : "top-full mt-1",
            align === "end" ? "right-0" : "left-0",
          )}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}

interface MenuItemProps {
  onSelect: () => void;
  children: ReactNode;
  icon?: ReactNode;
  /** Shows a tick for the current choice. */
  selected?: boolean;
  danger?: boolean;
  hint?: ReactNode;
}

export function MenuItem({ onSelect, children, icon, selected, danger = false, hint }: MenuItemProps) {
  const isChoice = selected !== undefined;
  return (
    <button
      type="button"
      role={isChoice ? "menuitemradio" : "menuitem"}
      aria-checked={isChoice ? selected : undefined}
      data-close-menu=""
      onClick={onSelect}
      className={cx(
        "flex min-h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] hover:bg-sunken focus:bg-sunken focus:outline-none max-sm:min-h-10",
        danger ? "text-danger" : "text-text",
      )}
    >
      {icon ? <span className="flex size-5 items-center justify-center text-muted">{icon}</span> : null}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {hint ? <span className="text-xs text-muted">{hint}</span> : null}
      {selected ? <Check className="size-4 text-brand-ink" aria-hidden="true" /> : null}
    </button>
  );
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <p className="px-2 pt-2 pb-1 text-xs font-medium text-muted">{children}</p>;
}

export function MenuDivider() {
  return <div className="my-1 h-px bg-line" role="separator" />;
}
