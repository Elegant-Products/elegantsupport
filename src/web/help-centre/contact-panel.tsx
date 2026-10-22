import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useWidgetSettings } from "../api/queries";
import { useModalDialog } from "../components/modal";
import { Skeleton } from "../components/states";
import { DoneStep } from "../widget/done-step";
import { FormStep } from "../widget/form-step";
import { WidgetButton } from "../widget/widget-ui";
import { WidgetPanel } from "../widget/widget-panel";
import { useAwayUntil } from "../widget/use-away-until";

interface ContactPanelProps {
  open: boolean;
  /** The message the form starts with, e.g. what the customer searched for. */
  initialMessage: string;
  helpCentreTitle: string;
  workspaceName: string;
  logoUrl: string | null;
  brandColor: string;
  onClose: () => void;
}

/**
 * Contact us on the help centre: the website widget's contact form, in the
 * widget's own panel, over the page. It follows the widget's settings (name
 * and subject fields, attachments, spam protection). Like the widget preview,
 * nothing is sent yet.
 */
export function ContactPanel({ open, initialMessage, helpCentreTitle, workspaceName, logoUrl, brandColor, onClose }: ContactPanelProps) {
  const { t } = useTranslation("helpCentre");
  const widget = useWidgetSettings();
  const awayUntil = useAwayUntil();
  const panelRef = useRef<HTMLDivElement>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  function focusFirstField() {
    panelRef.current?.querySelector<HTMLElement>("input, textarea, button")?.focus();
  }

  function close() {
    setSentTo(null);
    onClose();
  }

  const dialogProps = useModalDialog(open, close, focusFirstField);

  function body() {
    if (widget.isPending) {
      return (
        <div className="flex flex-col gap-3 p-4" aria-busy="true">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      );
    }
    if (!widget.data) {
      return (
        <div role="alert" className="flex flex-col items-start gap-3 p-4 text-[13px]">
          <p>{t("contact.failed")}</p>
          <WidgetButton brandColor={brandColor} onClick={() => void widget.refetch()}>
            {t("contact.retry")}
          </WidgetButton>
        </div>
      );
    }
    if (sentTo !== null) {
      return <DoneStep brandColor={brandColor} title={t("widget:sent.title")} body={t("widget:sent.body", { email: sentTo })} onBack={close} />;
    }
    return <FormStep settings={widget.data} brandColor={brandColor} initialMessage={initialMessage} onBack={close} onSent={setSentTo} />;
  }

  return (
    <dialog
      {...dialogProps}
      aria-label={t("contact.label")}
      className="mt-auto mr-6 mb-6 ml-auto max-w-[calc(100vw-32px)] overflow-visible bg-transparent p-0 backdrop:bg-backdrop max-sm:mx-auto max-sm:mb-4"
    >
      {open ? (
        <div ref={panelRef}>
          <WidgetPanel
            brandColor={brandColor}
            workspaceName={workspaceName}
            logoUrl={logoUrl}
            helpCentreName={helpCentreTitle}
            welcome={widget.data?.welcomeMessage ?? ""}
            awayUntil={awayUntil}
            onClose={close}
          >
            {body()}
          </WidgetPanel>
        </div>
      ) : null}
    </dialog>
  );
}
