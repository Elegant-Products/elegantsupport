import { useTranslation } from "react-i18next";
import type { Attachment } from "../../../shared/types";
import { useUploadAttachment } from "../../api/queries";
import { useFileUploads } from "../../lib/use-file-uploads";
import { errorMessage } from "../../lib/validation";

/**
 * The files on a reply, note or new conversation (lib/use-file-uploads.ts), uploaded
 * to the workspace with progress. The composer and the New conversation view share this.
 */
export function useMessageAttachments(initial: Attachment[]) {
  const { t } = useTranslation();
  const uploadAttachment = useUploadAttachment();
  return useFileUploads<Attachment>({
    initial,
    upload: (file, onProgress) => uploadAttachment.mutateAsync({ file, onProgress }),
    words: {
      blocked: (fileName) => t("attachments.blocked", { name: fileName }),
      tooLarge: (fileName, limit) => t("attachments.tooLarge", { name: fileName, limit }),
      failed: (failure, fileName) => {
        const fallback = t("attachments.uploadFailed", { name: fileName });
        // errorMessage is null only for no error at all, which a failed upload never is.
        return errorMessage(failure, fallback) ?? fallback;
      },
    },
  });
}

export type MessageAttachments = ReturnType<typeof useMessageAttachments>;
