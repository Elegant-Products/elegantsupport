import { useTranslation } from "react-i18next";
import type { Profile } from "../../../shared/types";
import { useUpdateProfile } from "../../api/queries";
import { Avatar } from "../../components/badges";
import { ImageUpload } from "../../components/image-upload";
import { useToast } from "../../components/toast";
import { agentAvatar } from "../../lib/agent-avatar";
import { errorMessage } from "../../lib/validation";

/** A photo larger than this is refused before it uploads. */
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const PHOTO_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
const PREVIEW_SIZE = 72;

/**
 * The agent's photo: a square preview of it (or their initials), Upload and
 * Remove. A picked photo is shown whole, filling the square from its middle;
 * there is no cropping step. It saves as soon as it uploads.
 */
export function ProfilePhoto({ profile }: { profile: Profile }) {
  const { t } = useTranslation("profile");
  const { showToast } = useToast();
  const updateProfile = useUpdateProfile();

  function savePhoto(avatarUrl: string | null, toast: string) {
    updateProfile.mutate({ avatarUrl }, { onSuccess: () => showToast(toast) });
  }

  return (
    <ImageUpload
      preview={<Avatar {...agentAvatar(profile)} square size={PREVIEW_SIZE} standalone />}
      hasImage={profile.avatarUrl !== null}
      types={PHOTO_TYPES}
      maxBytes={MAX_PHOTO_BYTES}
      textKey="profile:photo"
      saving={updateProfile.isPending}
      saveError={errorMessage(updateProfile.error, t("common:states.saveFailed"))}
      onUploaded={(url) => savePhoto(url, t("photo.updated"))}
      onRemove={() => savePhoto(null, t("photo.removed"))}
    />
  );
}
