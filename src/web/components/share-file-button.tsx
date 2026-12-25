import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { MobileApp } from "../lib/native-app";
import { Button } from "./button";
import type { ButtonSize, ButtonVariant } from "./button-classes";

/** The file passes through the phone's memory on its way to the share sheet. Attachments stop at 20 MB; only a big data export is over this. */
const MAX_SHARED_BYTES = 50 * 1024 * 1024;

interface ShareFileButtonProps {
  app: MobileApp;
  href: string;
  fileName: string;
  label?: string;
  variant: ButtonVariant;
  size: ButtonSize;
  icon?: ReactNode;
  className?: string;
  children: ReactNode;
}

function readBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    // A data URL is "data:<type>;base64,<the file>".
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.readAsDataURL(file);
  });
}

/** DownloadLink in the mobile app, whose web view can't download: the phone's share sheet saves the file or opens it in another app. */
export function ShareFileButton({ app, href, fileName, label, variant, size, icon, className, children }: ShareFileButtonProps) {
  const { t } = useTranslation();
  const [preparing, setPreparing] = useState(false);

  async function share() {
    setPreparing(true);
    try {
      const response = await fetch(href);
      if (!response.ok) {
        throw new Error(`The file answered ${response.status}`);
      }
      if (Number(response.headers.get("Content-Length")) > MAX_SHARED_BYTES) {
        window.alert(t("attachments.tooLargeForPhone", { name: fileName }));
        return;
      }
      const file = await response.blob();
      app.shareFile({ fileName, contentType: file.type, base64: await readBase64(file) });
    } catch {
      window.alert(t("attachments.downloadFailed", { name: fileName }));
    } finally {
      setPreparing(false);
    }
  }

  return (
    <Button variant={variant} size={size} icon={icon} loading={preparing} aria-label={label} className={className} onClick={() => void share()}>
      {children}
    </Button>
  );
}
