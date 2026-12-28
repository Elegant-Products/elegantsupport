import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode, type SyntheticEvent } from "react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { cx } from "../lib/cx";
import { Button, IconButton } from "./button";
import { TextInput } from "./fields";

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

/**
 * Opens and closes a <dialog> as a modal when `open` changes, so focus is
 * trapped and the page behind is inert. Escape and a click on the backdrop
 * call `onDismiss`, which is `onClose` unless the owner says otherwise (to
 * ask before discarding input, or to ignore them). Spread the returned props
 * onto the <dialog>. `onOpened` runs right after it opens.
 */
export function useModalDialog(open: boolean, onClose: () => void, onOpened?: () => void, onDismiss: () => void = onClose) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pressStartedOnBackdrop = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (open && !dialog.open) {
      dialog.showModal();
      onOpened?.();
    }
    if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  function onCancel(event: SyntheticEvent<HTMLDialogElement>) {
    // Escape: let the owner close it, so `open` stays the one source of truth.
    event.preventDefault();
    onDismiss();
  }

  function onMouseDown(event: MouseEvent<HTMLDialogElement>) {
    pressStartedOnBackdrop.current = event.target === dialogRef.current;
  }

  function onClick(event: MouseEvent<HTMLDialogElement>) {
    // A drag that starts in a field (selecting text) and ends on the backdrop is a click on the
    // <dialog> too, so the press has to have started on the backdrop as well.
    const clickedBackdrop = event.target === dialogRef.current && pressStartedOnBackdrop.current;
    if (clickedBackdrop) {
      onDismiss();
    }
  }

  return { ref: dialogRef, onClose, onCancel, onMouseDown, onClick };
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
  /**
   * False for a dialog that must be answered with its own buttons, like a
   * one-time secret: Escape and a click outside do nothing and there is no
   * close button. The footer then has to hold the way out.
   */
  dismissible?: boolean;
  /** True while the dialog holds input that closing would lose: Escape, a click outside and the close button ask first. */
  hasUnsavedInput?: boolean;
}

/**
 * A dialog for decisions the user can't continue past. Built on <dialog>, so
 * focus is trapped, Escape closes it and the page behind is inert. When it
 * opens, focus goes to the first field in the body, or to the close button.
 */
export function Modal({ open, onClose, title, description, children, footer, width = "narrow", dismissible = true, hasUnsavedInput = false }: ModalProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const bodyRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [askingToDiscard, setAskingToDiscard] = useState(false);

  function askBeforeClosing() {
    if (hasUnsavedInput) {
      setAskingToDiscard(true);
      return;
    }
    onClose();
  }

  function discardAndClose() {
    setAskingToDiscard(false);
    onClose();
  }

  function ignoreDismiss() {}

  const dismiss = dismissible ? askBeforeClosing : ignoreDismiss;
  const dialogProps = useModalDialog(open, onClose, () => focusStartingPoint(bodyRef.current, closeButtonRef.current), dismiss);

  return (
    <>
      <dialog
        {...dialogProps}
        aria-labelledby={titleId}
        className={cx(
          "m-auto rounded-panel border border-line bg-surface p-0 text-text shadow-modal backdrop:bg-backdrop",
          width === "wide" ? "w-[min(720px,calc(100vw-32px))]" : "w-[min(480px,calc(100vw-32px))]",
        )}
      >
        {open ? (
          <div className="flex flex-col">
            <div className="flex items-start justify-between gap-4 px-5 pt-5">
              <div className="flex min-w-0 flex-col gap-1">
                <h2 id={titleId} className="text-base font-semibold wrap-anywhere">
                  {title}
                </h2>
                {description ? <p className="text-muted">{description}</p> : null}
              </div>
              {dismissible ? (
                <IconButton ref={closeButtonRef} label={t("actions.close")} size="small" onClick={askBeforeClosing}>
                  <X className="size-4" aria-hidden="true" />
                </IconButton>
              ) : null}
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
      {hasUnsavedInput ? (
        <ConfirmDialog
          open={askingToDiscard}
          onClose={() => setAskingToDiscard(false)}
          onConfirm={discardAndClose}
          title={t("modal.discardTitle")}
          body={t("modal.discardBody")}
          confirmLabel={t("modal.discard")}
          cancelLabel={t("modal.keepEditing")}
          danger
        />
      ) : null}
    </>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  /** Defaults to "Cancel". */
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
  error?: string | null;
  /**
   * For an action that can't be undone, like deleting a workspace: the text (its name)
   * the person types, exactly, before the action's button works.
   */
  confirmationText?: string;
}

/** "Delete this article?" with Cancel and the action itself. */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  body,
  confirmLabel,
  cancelLabel,
  danger = false,
  loading = false,
  error,
  confirmationText,
}: ConfirmDialogProps) {
  const { t } = useTranslation();
  const [typedText, setTypedText] = useState("");
  const confirmationFieldId = useId();

  // Each time the dialog opens, the field starts empty.
  useEffect(() => {
    if (!open) {
      setTypedText("");
    }
  }, [open]);

  const needsTypedText = confirmationText !== undefined;
  const typedTextMatches = typedText === confirmationText;
  const confirmBlocked = needsTypedText && !typedTextMatches;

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
          <Button onClick={onClose}>{cancelLabel ?? t("actions.cancel")}</Button>
          <Button variant={danger ? "danger" : "primary"} onClick={onConfirm} loading={loading} disabled={confirmBlocked}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {needsTypedText ? (
        <TextInput
          id={confirmationFieldId}
          label={t("modal.typeToConfirm", { text: confirmationText })}
          value={typedText}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => setTypedText(event.target.value)}
        />
      ) : null}
    </Modal>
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
