import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { cx } from "../lib/cx";
import { phoneTapHeight } from "./tap-area";

/**
 * Small messages that dismiss themselves: "Reply sent", "Copied".
 * Only for things the user can safely miss. Errors that need action go
 * inline, next to the control that failed. An error toast is only for a
 * failure when the agent may have moved on (an Undo pressed on another page,
 * or a change that showed before it was saved), and it always carries a Retry button.
 */

/** One button on a toast, such as "Open" on "New chat from Elena". */
interface ToastAction {
  label: string;
  onSelect: () => void;
}

interface Toast {
  id: number;
  message: string;
  tone: "success" | "info" | "error";
  action?: ToastAction;
}

interface ToastContextValue {
  showToast: (message: string, tone?: Toast["tone"], action?: ToastAction) => void;
}

/** A toast with a button stays longer, so there's time to reach it. */
const PLAIN_TOAST_MS = 3200;
const ACTION_TOAST_MS = 7000;

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, tone: Toast["tone"] = "success", action?: ToastAction) => {
      const id = Date.now() + Math.random();
      setToasts((current) => [...current, { id, message, tone, action }]);
      const lifetime = action ? ACTION_TOAST_MS : PLAIN_TOAST_MS;
      setTimeout(() => dismiss(id), lifetime);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-5 z-50 flex flex-col items-center gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="flex max-w-full items-center gap-2 rounded-full bg-inverse px-4 py-2 text-[13px] font-medium text-inverse-text shadow-menu"
          >
            <ToastIcon tone={toast.tone} />
            {toast.message}
            {toast.action ? (
              <button
                type="button"
                onClick={() => {
                  toast.action?.onSelect();
                  dismiss(toast.id);
                }}
                className={cx(
                  "pointer-events-auto relative -my-1 ml-1 shrink-0 rounded-full px-2.5 py-1 font-semibold underline-offset-2 hover:underline",
                  phoneTapHeight,
                )}
              >
                {toast.action.label}
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastIcon({ tone }: { tone: Toast["tone"] }) {
  if (tone === "success") {
    return <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />;
  }
  if (tone === "error") {
    return <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />;
  }
  return <Info className="size-4 shrink-0" aria-hidden="true" />;
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used inside ToastProvider");
  }
  return context;
}
