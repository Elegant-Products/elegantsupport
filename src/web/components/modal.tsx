import { useEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { cx } from "../lib/cx";
import { Button, IconButton } from "./button";

const FIRST_FIELD_SELECTOR = "input:not([type=hidden]):not(:disabled), textarea:not(:disabled), select:not(:disabled)";

/** Puts the cursor in the first field of the dialog body, or on the close button when the dialog has no fields. */
function focusStartingPoint(body: HTMLElement | null, closeButton: HTMLElement | null) {
  const firstField = body?.querySelector<HTMLElement>(FIRST_FIELD_SELECTOR);
  if (firstField) {
    firstField.focus();
    return;
  }
  closeButton?.focus();
}

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  /** Buttons for the bottom row. The main action goes last. */
  footer?: ReactNode;
  width?: "narrow" | "wide";
}

/**
 * A dialog for decisions the user can't continue past. Built on <dialog>, so
 * focus is trapped, Escape closes it and the page behind is inert. When it
 * opens, focus goes to the first field in the body, or to the close button.
 */
export function Modal({ open, onClose, title, description, children, footer, width = "narrow" }: ModalProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (open && !dialog.open) {
      dialog.showModal();
      focusStartingPoint(bodyRef.current, closeButtonRef.current);
    }
    if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) {
          onClose();
        }
      }}
      className={cx(
        "m-auto rounded-panel border border-line bg-surface p-0 text-text shadow-modal backdrop:bg-backdrop",
        width === "wide" ? "w-[min(720px,calc(100vw-32px))]" : "w-[min(480px,calc(100vw-32px))]",
      )}
    >
      {open ? (
        <div className="flex flex-col">
          <div className="flex items-start justify-between gap-4 px-5 pt-5">
            <div className="flex flex-col gap-1">
              <h2 className="text-base font-semibold">{title}</h2>
              {description ? <p className="text-muted">{description}</p> : null}
            </div>
            <IconButton ref={closeButtonRef} label={t("actions.close")} size="small" onClick={onClose}>
              <X className="size-4" aria-hidden="true" />
            </IconButton>
          </div>
          {children ? (
            <div ref={bodyRef} className="px-5 pt-4">
              {children}
            </div>
          ) : null}
          {footer ? <div className="mt-5 flex justify-end gap-2 border-t border-line bg-paper px-5 py-3">{footer}</div> : <div className="h-5" />}
        </div>
      ) : null}
    </dialog>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  loading?: boolean;
  error?: string | null;
}

/** "Delete this article?" with Cancel and the action itself. */
export function ConfirmDialog({ open, onClose, onConfirm, title, body, confirmLabel, danger = false, loading = false, error }: ConfirmDialogProps) {
  const { t } = useTranslation();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={body}
      footer={
        <>
          {error ? (
            <p role="alert" className="mr-auto self-center text-[13px] text-danger">
              {error}
            </p>
          ) : null}
          <Button onClick={onClose}>{t("actions.cancel")}</Button>
          <Button variant={danger ? "danger" : "primary"} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    />
  );
}

interface FormModalFooterProps {
  /** The id of the <form> in the modal body. The submit button sits outside it, in the footer, so it names the form. */
  formId: string;
  submitLabel: string;
  loading: boolean;
  onCancel: () => void;
}

/** Cancel and the submit button, for a modal whose body is a form. */
export function FormModalFooter({ formId, submitLabel, loading, onCancel }: FormModalFooterProps) {
  const { t } = useTranslation();
  return (
    <>
      <Button onClick={onCancel}>{t("actions.cancel")}</Button>
      <Button type="submit" form={formId} variant="primary" loading={loading}>
        {submitLabel}
      </Button>
    </>
  );
}
