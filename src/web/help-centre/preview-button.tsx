import { useMutation } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api } from "../api";
import { Button } from "../components/button";
import { errorMessage } from "../lib/validation";
import { InlineMessage } from "../components/states";

/**
 * Settings → Help centre → Preview: asks the server for a short-lived preview link and
 * opens it in a new tab. The link works on whatever address the help centre has, so
 * it needs no dashboard cookie there.
 */
export function HelpCentrePreviewButton() {
  const { t } = useTranslation("helpCentre");
  const createPreview = useMutation({ mutationFn: () => api.createHelpCentrePreview() });

  function openPreview() {
    // The tab opens during the click, so the browser doesn't block it; the link follows.
    const tab = window.open("", "_blank");
    if (tab) {
      tab.opener = null;
    }
    createPreview.mutate(undefined, {
      onSuccess: (preview) => {
        if (tab) {
          tab.location.replace(preview.url);
          return;
        }
        window.open(preview.url, "_blank", "noopener");
      },
      onError: () => tab?.close(),
    });
  }

  return (
    <>
      <Button size="small" icon={<ExternalLink className="size-4" aria-hidden="true" />} loading={createPreview.isPending} onClick={openPreview}>
        {t("settings.site.preview")}
      </Button>
      {createPreview.isError ? <InlineMessage tone="error">{errorMessage(createPreview.error, t("settings.site.previewFailed"))}</InlineMessage> : null}
    </>
  );
}
