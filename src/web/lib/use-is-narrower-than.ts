import { useLayoutEffect, useState, type RefObject } from "react";

/** How many pixels a rem is on this page. */
function remInPixels(): number {
  return parseFloat(getComputedStyle(document.documentElement).fontSize);
}

/**
 * Whether the element is narrower than `widthRem`, kept up to date as it
 * resizes. Undefined until the first measurement, which happens before the
 * first paint, so nothing draws at the wrong width.
 */
export function useIsNarrowerThan(ref: RefObject<HTMLElement | null>, widthRem: number): boolean | undefined {
  const [isNarrow, setIsNarrow] = useState<boolean>();

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }
    function measure() {
      if (element) {
        setIsNarrow(element.clientWidth < widthRem * remInPixels());
      }
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, widthRem]);

  return isNarrow;
}
