import type { ReactNode } from "react";
import { cx } from "../lib/cx";

interface WidgetPanelProps {
  /** Closed, the panel stays in the page but hidden, so a chat or a half-written message is still there when it opens again. */
  open: boolean;
  enlarged: boolean;
  /** Enlarged, there is room for the chat beside the other screens. */
  sideBySide: boolean;
  label: string;
  onShrink: () => void;
  children: ReactNode;
}

function sizeClasses(enlarged: boolean, sideBySide: boolean): string {
  if (!enlarged) {
    return "h-[620px] min-h-0 w-[380px] max-w-full shrink";
  }
  const width = sideBySide ? "w-[960px]" : "w-[760px]";
  return `fixed inset-0 z-20 m-auto h-[680px] max-h-[calc(100dvh-40px)] max-w-[calc(100vw-40px)] ${width}`;
}

/**
 * The widget's open panel. It sits above the launcher and shrinks to fit a short
 * window; enlarged, it moves to the middle of the page with the page dimmed and blurred behind it,
 * and pressing the page makes it small again.
 */
export function WidgetPanel({ open, enlarged, sideBySide, label, onShrink, children }: WidgetPanelProps) {
  return (
    <>
      {open && enlarged ? <div className="fixed inset-0 z-10 bg-black/45 backdrop-blur-xs" onClick={onShrink} aria-hidden="true" /> : null}
      <div
        role="dialog"
        aria-label={label}
        aria-modal={enlarged ? true : undefined}
        hidden={!open}
        className={cx(
          "flex flex-col overflow-hidden rounded-[18px] bg-widget-bg text-[14px] font-medium text-widget-text shadow-[0_16px_48px_rgb(20_28_60/0.2),0_2px_6px_rgb(20_28_60/0.08)]",
          sizeClasses(enlarged, sideBySide),
        )}
      >
        {children}
      </div>
    </>
  );
}
