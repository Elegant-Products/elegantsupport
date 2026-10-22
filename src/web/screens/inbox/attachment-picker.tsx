import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { useTranslation } from "react-i18next";
import { Paperclip, Upload } from "lucide-react";
import { AttachmentUpload } from "../../components/attachment";
import { IconButton } from "../../components/button";
import { InlineMessage } from "../../components/states";
import type { MessageAttachments } from "./use-message-attachments";

/**
 * Attaching files to a message: the paperclip button, dropping files on the
 * message, and the chips of the files on it. The composer and the New
 * conversation view both use these with useMessageAttachments.
 */

/** The paperclip: opens the file picker, any number of files. */
export function AttachButton({ onFiles }: { onFiles: (files: File[]) => void }) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);

  function picked(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    // Cleared, so picking the same file again after removing it still counts as a change.
    event.target.value = "";
    if (files.length > 0) {
      onFiles(files);
    }
  }

  return (
    <>
      <IconButton size="small" label={t("attachments.attach")} onClick={() => inputRef.current?.click()}>
        <Paperclip className="size-4" aria-hidden="true" />
      </IconButton>
      <input ref={inputRef} type="file" multiple hidden onChange={picked} />
    </>
  );
}

/** The files on the message, then a line for each file that was refused or didn't upload. Shows nothing while there are none. */
export function AttachmentTray({ attachments }: { attachments: MessageAttachments }) {
  const { t } = useTranslation();
  const { files, refusals } = attachments;
  if (files.length === 0 && refusals.length === 0) {
    return null;
  }

  const problems: string[] = [...refusals];
  for (const picked of files) {
    if (picked.error) {
      problems.push(picked.error);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {files.length > 0 ? (
        <ul aria-label={t("attachments.list")} className="flex flex-wrap gap-2">
          {files.map((picked) => (
            <li key={picked.key} className="max-w-full min-w-0">
              <AttachmentUpload
                file={picked}
                status={picked.status}
                progress={picked.progress}
                onRemove={() => attachments.remove(picked.key)}
                onRetry={() => attachments.retry(picked.key)}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {problems.map((problem) => (
        <InlineMessage key={problem} tone="error">
          {problem}
        </InlineMessage>
      ))}
    </div>
  );
}

function carriesFiles(event: DragEvent): boolean {
  return event.dataTransfer.types.includes("Files");
}

/**
 * Lets files be dropped anywhere on an area. Spread `dropProps` onto the area
 * (it needs `relative` for the overlay) and render <DropOverlay> inside it.
 * Entering and leaving child elements fire their own drag events, so a counter
 * tells when the drag has really left the area.
 */
export function useFileDrop(onFiles: (files: File[]) => void) {
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);

  function onDragEnter(event: DragEvent) {
    if (!carriesFiles(event)) {
      return;
    }
    event.preventDefault();
    depth.current += 1;
    setDragging(true);
  }

  function onDragOver(event: DragEvent) {
    if (carriesFiles(event)) {
      // Without this the browser opens the file instead of dropping it here.
      event.preventDefault();
    }
  }

  function onDragLeave(event: DragEvent) {
    if (!carriesFiles(event)) {
      return;
    }
    depth.current -= 1;
    if (depth.current <= 0) {
      depth.current = 0;
      setDragging(false);
    }
  }

  function onDrop(event: DragEvent) {
    if (!carriesFiles(event)) {
      return;
    }
    event.preventDefault();
    depth.current = 0;
    setDragging(false);
    onFiles(Array.from(event.dataTransfer.files));
  }

  return { dragging, dropProps: { onDragEnter, onDragOver, onDragLeave, onDrop } };
}

/** Covers the drop area while files are dragged over it. */
export function DropOverlay({ visible }: { visible: boolean }) {
  const { t } = useTranslation();
  if (!visible) {
    return null;
  }
  return (
    <div className="pointer-events-none absolute inset-2 z-10 flex items-center justify-center gap-2 rounded-panel border-2 border-dashed border-brand-500 bg-brand-50 text-sm font-medium text-brand-ink">
      <Upload className="size-4" aria-hidden="true" />
      {t("attachments.dropHere")}
    </div>
  );
}
