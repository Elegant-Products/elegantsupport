import { useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ImageUp, Trash2 } from "lucide-react";
import { useUploadImage } from "../api/queries";
import { formatBytes } from "../lib/format";
import { errorMessage } from "../lib/validation";
import { Button } from "./button";
import { InlineMessage } from "./states";

interface ImageUploadProps {
  /** What the image looks like where it's used, or its stand-in while there's none. */
  preview: ReactNode;
  hasImage: boolean;
  /** The image types it takes, like "image/png". */
  types: string[];
  maxBytes: number;
  /**
   * Where its words live, like "profile:photo". The keys under it are upload,
   * replace, remove, hint and uploadFailed, and wrongType and tooLarge, which
   * get the file's {{name}}; hint and tooLarge get the {{limit}}.
   */
  textKey: string;
  /** The uploaded image's address is being saved, or the image removed. */
  saving: boolean;
  saveError: string | null;
  onUploaded: (url: string) => void;
  onRemove: () => void;
}

/**
 * An image the user uploads, like a profile photo or a workspace logo: a
 * preview, Upload (Replace once there is one) and Remove. A file of the wrong
 * type or size is refused before it uploads; the owner saves the uploaded
 * image's address straight away.
 */
export function ImageUpload({ preview, hasImage, types, maxBytes, textKey, saving, saveError, onUploaded, onRemove }: ImageUploadProps) {
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadImage = useUploadImage();
  const [problem, setProblem] = useState<string | null>(null);
  const limit = formatBytes(maxBytes);

  /** Why the file can't be used, or null when it can. */
  function findProblem(file: File): string | null {
    if (!types.includes(file.type)) {
      return t(`${textKey}.wrongType`, { name: file.name });
    }
    if (file.size > maxBytes) {
      return t(`${textKey}.tooLarge`, { name: file.name, limit });
    }
    return null;
  }

  function pick(file: File) {
    const found = findProblem(file);
    setProblem(found);
    if (found) {
      return;
    }
    uploadImage.mutate(file, { onSuccess: ({ url }) => onUploaded(url) });
  }

  const uploadError = errorMessage(uploadImage.error, t(`${textKey}.uploadFailed`));
  const error = problem ?? uploadError ?? saveError;
  const busy = uploadImage.isPending || saving;

  return (
    <div className="flex flex-wrap items-center gap-4">
      {preview}
      <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <Button size="small" icon={<ImageUp className="size-4" aria-hidden="true" />} loading={busy} onClick={() => fileInputRef.current?.click()}>
            {hasImage ? t(`${textKey}.replace`) : t(`${textKey}.upload`)}
          </Button>
          {hasImage ? (
            <Button size="small" variant="ghost" icon={<Trash2 className="size-4" aria-hidden="true" />} disabled={busy} onClick={onRemove}>
              {t(`${textKey}.remove`)}
            </Button>
          ) : null}
        </div>
        {error ? <InlineMessage tone="error">{error}</InlineMessage> : <p className="text-[13px] text-muted">{t(`${textKey}.hint`, { limit })}</p>}
      </div>
      {/* Hidden: the Upload button opens the system file picker. */}
      <input
        ref={fileInputRef}
        type="file"
        accept={types.join(",")}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            pick(file);
          }
          event.target.value = "";
        }}
      />
    </div>
  );
}
