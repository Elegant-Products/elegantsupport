import { useTranslation } from "react-i18next";
import type { WidgetAttachment } from "../../shared/types";
import { useFileUploads } from "../lib/use-file-uploads";
import type { UploadFile } from "./chat-conversation";
import { failureText } from "./widget-api";

/**
 * The files on the message a customer is writing in the widget (lib/use-file-uploads.ts,
 * shared with the dashboard), uploaded with the chat's or the visitor's token.
 */
export function useWidgetUploads(uploadFile: UploadFile | null) {
  const { t } = useTranslation("widget");
  return useFileUploads<WidgetAttachment>({
    initial: [],
    upload: uploadFile,
    words: {
      blocked: (fileName) => t("files.blocked", { name: fileName }),
      tooLarge: (fileName, limit) => t("files.tooLarge", { name: fileName, limit }),
      failed: (failure, fileName) => failureText(failure, t("files.uploadFailed", { name: fileName })),
    },
  });
}
