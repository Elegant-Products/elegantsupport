import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Mail } from "lucide-react";
import type { Id } from "../../../shared/types";
import { useOriginalEmail } from "../../api/queries";
import { Button } from "../../components/button";
import { Callout } from "../../components/callout";
import { Modal } from "../../components/modal";
import { SectionError, Skeleton } from "../../components/states";
import { ORIGINAL_EMAIL_SANDBOX, originalEmailDocument } from "../../lib/original-email";

const EMAIL_HEIGHT = "h-[min(65vh,720px)]";

/** Under a customer's email: opens it with the design it was sent with. The thread shows only its text. */
export function OriginalEmailButton({ messageId }: { messageId: Id }) {
  const { t } = useTranslation("inbox");
  const [open, setOpen] = useState(false);
  return (
    <>
      <div>
        <Button size="small" icon={<Mail className="size-4" aria-hidden="true" />} onClick={() => setOpen(true)}>
          {t("originalEmail.view")}
        </Button>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title={t("originalEmail.title")} width="wide">
        <OriginalEmailContent messageId={messageId} />
      </Modal>
    </>
  );
}

function OriginalEmailContent({ messageId }: { messageId: Id }) {
  const { t } = useTranslation("inbox");
  const email = useOriginalEmail(messageId);
  if (email.isPending) {
    return <Skeleton className={`${EMAIL_HEIGHT} w-full`} />;
  }
  if (email.isError) {
    return <SectionError what={t("originalEmail.title")} onRetry={() => void email.refetch()} retrying={email.isFetching} />;
  }
  if (email.data.html !== null) {
    return <HtmlEmail html={email.data.html} />;
  }
  if (email.data.text === "") {
    return <p className="text-muted">{t("originalEmail.empty")}</p>;
  }
  return (
    <pre
      tabIndex={0}
      aria-label={t("originalEmail.title")}
      className="max-h-[65vh] overflow-auto font-sans text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap"
    >
      {email.data.text}
    </pre>
  );
}

/** The email in a locked-down frame (lib/original-email.ts), its images from the internet hidden until asked for. */
function HtmlEmail({ html }: { html: string }) {
  const { t } = useTranslation("inbox");
  const [showRemoteImages, setShowRemoteImages] = useState(false);
  const email = originalEmailDocument(html, showRemoteImages);
  const hidesImages = email.hasRemoteImages && !showRemoteImages;
  return (
    <div className="flex flex-col gap-3">
      {hidesImages ? (
        <Callout tone="info" title={t("originalEmail.imagesHidden")}>
          <div className="flex flex-col items-start gap-2">
            <p>{t("originalEmail.imagesHiddenBody")}</p>
            <Button size="small" onClick={() => setShowRemoteImages(true)}>
              {t("originalEmail.showImages")}
            </Button>
          </div>
        </Callout>
      ) : null}
      <iframe
        // A frame keeps its first policy, so showing the images needs a new one.
        key={String(showRemoteImages)}
        sandbox={ORIGINAL_EMAIL_SANDBOX}
        referrerPolicy="no-referrer"
        srcDoc={email.html}
        title={t("originalEmail.title")}
        className={`${EMAIL_HEIGHT} w-full rounded-control border border-line bg-white`}
      />
    </div>
  );
}
