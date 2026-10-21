import { useId, type KeyboardEvent } from "react";
import { Check, Plus } from "lucide-react";
import { cx } from "../lib/cx";

export interface Swatch<Value extends string> {
  value: Value;
  /** Read by screen readers and shown as a tooltip. */
  label: string;
  /** A colour token, e.g. var(--es-ocean), or a hex value from data. */
  color: string;
  /**
   * An "add your own" swatch: an outlined circle with a + until it is chosen,
   * then filled with `color`. Used for a custom colour after the palette.
   */
  custom?: boolean;
}

interface SwatchGroupProps<Value extends string> {
  label: string;
  /** May match no swatch, e.g. when a custom colour is in use. */
  value: Value | null;
  swatches: Swatch<Value>[];
  onChange: (value: Value) => void;
}

/**
 * Pick one colour from a fixed palette, like Basecamp's colour picker.
 * A radio group: arrow keys move between colours, the choice applies at once.
 */
export function SwatchGroup<Value extends string>({ label, value, swatches, onChange }: SwatchGroupProps<Value>) {
  const labelId = useId();
  const hasSelection = swatches.some((swatch) => swatch.value === value);

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const step = stepForKey(event.key);
    if (step === 0) {
      return;
    }
    event.preventDefault();
    const index = Math.max(
      0,
      swatches.findIndex((swatch) => swatch.value === value),
    );
    const next = swatches[(index + step + swatches.length) % swatches.length];
    onChange(next.value);
    const group = event.currentTarget.parentElement;
    group?.querySelector<HTMLButtonElement>(`[data-value="${next.value}"]`)?.focus();
  }

  return (
    <div className="flex flex-col gap-2">
      <span id={labelId} className="text-[13px] font-medium text-ink">
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={labelId} className="grid w-fit grid-cols-6 gap-2.5">
        {swatches.map((swatch, index) => {
          const selected = swatch.value === value;
          // With nothing chosen yet, Tab still needs a way into the group.
          const focusable = selected || (!hasSelection && index === 0);
          const showPlus = swatch.custom === true && !selected;
          return (
            <button
              key={swatch.value}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={swatch.label}
              title={swatch.label}
              data-value={swatch.value}
              tabIndex={focusable ? 0 : -1}
              onClick={() => onChange(swatch.value)}
              onKeyDown={onKeyDown}
              style={showPlus ? undefined : { backgroundColor: swatch.color }}
              className={cx(
                "flex size-9 items-center justify-center rounded-full transition-transform",
                "focus-visible:shadow-focus focus-visible:outline-none",
                showPlus && "border-2 border-dashed border-line-strong bg-surface text-muted hover:border-muted hover:text-ink",
                selected ? "ring-2 ring-ink ring-offset-2 ring-offset-surface" : "hover:scale-110",
              )}
            >
              {showPlus ? <Plus className="size-4" aria-hidden="true" /> : null}
              {selected ? <Check className="size-4 text-white" strokeWidth={3} aria-hidden="true" /> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function stepForKey(key: string): number {
  if (key === "ArrowRight" || key === "ArrowDown") {
    return 1;
  }
  if (key === "ArrowLeft" || key === "ArrowUp") {
    return -1;
  }
  return 0;
}
