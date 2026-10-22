import { useTranslation } from "react-i18next";
import type { Workspace } from "../../../shared/types";
import { useUpdateWorkspace } from "../../api/queries";
import { ImageUpload } from "../../components/image-upload";
import { Card } from "../../components/layout";
import { useToast } from "../../components/toast";
import { WorkspaceLogo } from "../../components/workspace-logo";
import { errorMessage } from "../../lib/validation";

/** A logo larger than this is refused before it uploads. */
const MAX_LOGO_BYTES = 2 * 1024 * 1024;
/** No SVG: it can carry a script, which would run on the help centre. */
const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];

/**
 * The workspace's logo for the help centre's and the widget's headers: a
 * preview on the brand colour, as customers will see it, Upload and Remove.
 * It saves as soon as it uploads; without one, the initials show.
 */
export function BrandingLogo({ workspace }: { workspace: Workspace }) {
  const { t } = useTranslation("settings");
  const { showToast } = useToast();
  const updateWorkspace = useUpdateWorkspace();

  function saveLogo(logoUrl: string | null, toast: string) {
    updateWorkspace.mutate({ logoUrl }, { onSuccess: () => showToast(toast) });
  }

  const preview = (
    <div className="flex h-14 min-w-14 items-center justify-center rounded-control px-3" style={{ backgroundColor: workspace.brandColor }}>
      <WorkspaceLogo name={workspace.name} logoUrl={workspace.logoUrl} brandColor={workspace.brandColor} />
    </div>
  );

  return (
    <Card>
      <div className="flex flex-col gap-4 p-5">
        <div className="flex flex-col gap-1">
          <h2 className="text-[15px] font-semibold">{t("branding.logo.title")}</h2>
          <p className="text-[13px] text-muted">{t("branding.logo.description")}</p>
        </div>
        <ImageUpload
          preview={preview}
          hasImage={workspace.logoUrl !== null}
          types={LOGO_TYPES}
          maxBytes={MAX_LOGO_BYTES}
          textKey="settings:branding.logo"
          saving={updateWorkspace.isPending}
          saveError={errorMessage(updateWorkspace.error, t("common:states.saveFailed"))}
          onUploaded={(url) => saveLogo(url, t("branding.logo.updated"))}
          onRemove={() => saveLogo(null, t("branding.logo.removed"))}
        />
      </div>
    </Card>
  );
}
