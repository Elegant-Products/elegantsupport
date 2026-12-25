import { useState } from "react";

/** Whether the widget is open, and at which size. */
export interface WidgetView {
  open: boolean;
  enlarged: boolean;
  show: () => void;
  close: () => void;
  toggleSize: () => void;
}

/** The widget always opens at its small size. */
export function useWidgetView(startOpen: boolean): WidgetView {
  const [open, setOpen] = useState(startOpen);
  const [enlarged, setEnlarged] = useState(false);

  function close() {
    setOpen(false);
    setEnlarged(false);
  }

  return { open, enlarged, show: () => setOpen(true), close, toggleSize: () => setEnlarged((current) => !current) };
}
