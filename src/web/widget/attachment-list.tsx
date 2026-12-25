import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Paperclip } from "lucide-react";
import type { WidgetAttachment } from "../../shared/types";
import { cx } from "../lib/cx";
import { formatBytes } from "../lib/format";
import type { DownloadFile } from "./chat-conversation";
import { WidgetSpinner } from "./widget-ui";

/**
 * The files on one message in the transcript. The widget runs on someone else's site
 * with no cookie, so a file can't be a plain link: it's fetched with the chat's or the
 * visitor's token, then handed to the browser as a download.
 */

/** Hands the fetched file to the browser as a download under its own name. */
function saveFile(file: Blob, fileName: string) {
  const address = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = address;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // The download has started by now; a minute is plenty before the address is let go.
  window.setTimeout(() => URL.revokeObjectURL(address), 60_000);
}

interface AttachmentListProps {
  attachments: WidgetAttachment[];
  downloadFile: DownloadFile | null;
  /** The customer's own message sits on the right, a reply on the left. */
  alignEnd: boolean;
}

export function AttachmentList({ attachments, downloadFile, alignEnd }: AttachmentListProps) {
  if (attachments.length === 0 || downloadFile === null) {
    return null;
  }
  return (
    <ul className={cx("flex flex-col gap-1", alignEnd ? "items-end self-end" : "items-start")}>
      {attachments.map((attachment) => (
        <li key={attachment.id}>
          <AttachmentButton attachment={attachment} downloadFile={downloadFile} />
        </li>
      ))}
    </ul>
  );
}

function AttachmentButton({ attachment, downloadFile }: { attachment: WidgetAttachment; downloadFile: DownloadFile }) {
  const { t } = useTranslation("widget");
  const [downloading, setDownloading] = useState(false);
  const [failed, setFailed] = useState(false);

  async function download() {
    setDownloading(true);
    setFailed(false);
    try {
      saveFile(await downloadFile(attachment), attachment.fileName);
    } catch {
      setFailed(true);
    }
    setDownloading(false);
  }

  return (
    <span className="flex flex-col gap-0.5">
      <button
        type="button"
        onClick={() => void download()}
        disabled={downloading}
        className="inline-flex max-w-[240px] items-center gap-1.5 rounded-lg border border-widget-line bg-widget-bg px-2.5 py-1.5 text-left text-[13px] text-widget-text hover:bg-widget-sunken"
      >
        {downloading ? <WidgetSpinner /> : <Paperclip className="size-3.5 shrink-0 text-widget-muted" aria-hidden="true" />}
        <span className="min-w-0 truncate font-medium">{attachment.fileName}</span>
        <span className="shrink-0 text-widget-muted">{formatBytes(attachment.sizeBytes)}</span>
      </button>
      {failed ? (
        <span role="alert" className="text-xs text-[var(--es-red)]">
          {t("chat.downloadFailed")}
        </span>
      ) : null}
    </span>
  );
}
