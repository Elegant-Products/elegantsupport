import { useId, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cx } from "../lib/cx";

interface DisclosureRowProps {
  /** The always-visible line, which is also the button's name. Keep it to text and badges: the whole line is one button. */
  summary: ReactNode;
  /** What opens under the summary. Rendered only while open. */
  children: ReactNode;
}

/**
 * A row of a log that opens to show its details, like a webhook delivery's
 * request and response. Put it inside an <li> of a divided list.
 */
export function DisclosureRow({ summary, children }: DisclosureRowProps) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();

  return (
    <div className="flex flex-col">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={detailsId}
        onClick={() => setOpen(!open)}
        className="flex min-h-11 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-paper focus-visible:bg-paper focus-visible:shadow-focus focus-visible:outline-none"
      >
        <ChevronRight className={cx("size-4 shrink-0 text-muted transition-transform duration-150", open && "rotate-90")} aria-hidden="true" />
        <div className="min-w-0 flex-1">{summary}</div>
      </button>
      {open ? (
        <div id={detailsId} className="flex flex-col gap-4 pt-1 pr-4 pb-4 pl-11 max-sm:pl-4">
          {children}
        </div>
      ) : null}
    </div>
  );
}
