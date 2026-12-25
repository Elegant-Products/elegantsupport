import type { WidgetLayout } from "../../../shared/types";

/** A small drawing of a widget layout, for choosing one. Decoration: the option's words say the same. */
export function LayoutPicture({ layout }: { layout: WidgetLayout }) {
  return (
    <svg viewBox="0 0 44 64" className="h-16 w-11 text-brand-500" aria-hidden="true">
      <rect x="0.5" y="0.5" width="43" height="63" rx="5" className="fill-surface stroke-line-strong" />
      {layout === "tabs" ? <TabsDrawing /> : <SimpleDrawing />}
    </svg>
  );
}

function TabsDrawing() {
  return (
    <>
      <path d="M1 5.5A4.5 4.5 0 0 1 5.5 1h33A4.5 4.5 0 0 1 43 5.5V22H1z" fill="currentColor" />
      <rect x="5" y="17" width="34" height="10" rx="2.5" className="fill-surface stroke-line-strong" />
      <rect x="5" y="33" width="28" height="3" rx="1.5" className="fill-line-strong" />
      <rect x="5" y="40" width="22" height="3" rx="1.5" className="fill-line-strong" />
      <path d="M1 51.5h42" className="stroke-line-strong" />
      <circle cx="9" cy="57.5" r="2.5" fill="currentColor" />
      <circle cx="22" cy="57.5" r="2.5" className="fill-line-strong" />
      <circle cx="35" cy="57.5" r="2.5" className="fill-line-strong" />
    </>
  );
}

function SimpleDrawing() {
  return (
    <>
      <path d="M1 5.5A4.5 4.5 0 0 1 5.5 1h33A4.5 4.5 0 0 1 43 5.5V12H1z" fill="currentColor" />
      <rect x="5" y="17" width="34" height="8" rx="2.5" className="fill-none stroke-line-strong" />
      <rect x="5" y="31" width="28" height="3" rx="1.5" className="fill-line-strong" />
      <rect x="5" y="38" width="22" height="3" rx="1.5" className="fill-line-strong" />
      <rect x="5" y="48" width="15" height="9" rx="2.5" className="fill-none stroke-line-strong" />
      <rect x="24" y="48" width="15" height="9" rx="2.5" className="fill-none stroke-line-strong" />
    </>
  );
}
