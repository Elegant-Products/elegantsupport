import { Avatar } from "../components/badges";
import { Keys } from "../components/keys";
import { cx } from "../lib/cx";
import { Highlight } from "./highlight";
import type { PaletteGroup, PaletteItem } from "./palette-items";

interface PaletteListProps {
  listboxId: string;
  groups: PaletteGroup[];
  activeIndex: number;
  query: string;
  onHover: (index: number) => void;
  onChoose: (item: PaletteItem) => void;
  /** Puts the cursor back in the search field after a heading button removes itself. */
  refocusSearch: () => void;
}

export function optionId(listboxId: string, index: number): string {
  return `${listboxId}-option-${index}`;
}

/** The palette's grouped rows. Focus stays in the search field; the active row is marked with aria-activedescendant. */
export function PaletteList({ listboxId, groups, activeIndex, query, onHover, onChoose, refocusSearch }: PaletteListProps) {
  let index = 0;
  return (
    <div id={listboxId} role="listbox" className="flex flex-col pb-2">
      {groups.map((group) => {
        const headingId = `${listboxId}-${group.id}`;
        const firstIndex = index;
        index += group.items.length;
        return (
          <div key={group.id} role="group" aria-labelledby={headingId} className="flex flex-col px-2">
            <div className="flex items-center justify-between gap-2 px-2 pt-3 pb-1">
              <span id={headingId} className="text-xs font-medium text-muted">
                {group.label}
              </span>
              {group.headingAction ? (
                <button
                  type="button"
                  onClick={() => {
                    group.headingAction?.onClick();
                    refocusSearch();
                  }}
                  className="rounded px-1 text-xs font-medium text-brand-ink hover:underline"
                >
                  {group.headingAction.label}
                </button>
              ) : null}
            </div>
            {group.items.map((item, position) => {
              const itemIndex = firstIndex + position;
              return (
                <PaletteRow
                  key={item.id}
                  id={optionId(listboxId, itemIndex)}
                  item={item}
                  active={itemIndex === activeIndex}
                  query={query}
                  onHover={() => onHover(itemIndex)}
                  onChoose={() => onChoose(item)}
                />
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

interface PaletteRowProps {
  id: string;
  item: PaletteItem;
  active: boolean;
  query: string;
  onHover: () => void;
  onChoose: () => void;
}

function PaletteRow({ id, item, active, query, onHover, onChoose }: PaletteRowProps) {
  return (
    <div
      id={id}
      role="option"
      aria-selected={active}
      onMouseMove={onHover}
      // Keep the cursor in the search field when a row is clicked.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onChoose}
      className={cx("flex cursor-pointer items-center gap-3 rounded-control px-2 py-2", active && "bg-brand-50")}
    >
      <RowVisual item={item} active={active} />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[13px] font-medium text-ink">
          <Highlight text={item.title} query={query} />
        </span>
        {item.excerpt ? (
          <span className="truncate text-[13px] text-text">
            <Highlight text={item.excerpt} query={query} />
          </span>
        ) : null}
        {item.subtitle ? <span className="truncate text-xs text-muted">{item.subtitle}</span> : null}
      </div>
      {item.combo ? <Keys combo={item.combo} className="shrink-0" /> : null}
    </div>
  );
}

function RowVisual({ item, active }: { item: PaletteItem; active: boolean }) {
  if (item.avatarName) {
    return <Avatar name={item.avatarName} size={28} />;
  }
  const Icon = item.icon;
  return (
    <span
      aria-hidden="true"
      className={cx("flex size-7 shrink-0 items-center justify-center rounded-md", active ? "bg-brand-100 text-brand-ink" : "bg-sunken text-muted")}
    >
      {Icon ? <Icon className="size-4" /> : null}
    </span>
  );
}
