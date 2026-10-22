import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ImageUp, Trash2 } from "lucide-react";
import type { Profile } from "../../../shared/types";
import { useUpdateProfile, useUploadImage } from "../../api/queries";
import { Avatar } from "../../components/badges";
import { Button } from "../../components/button";
import { InlineMessage } from "../../components/states";
import { useToast } from "../../components/toast";
import { agentAvatar } from "../../lib/agent-avatar";
import { formatBytes } from "../../lib/format";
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
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadImage = useUploadImage();
  const updateProfile = useUpdateProfile();
  const [problem, setProblem] = useState<string | null>(null);

  /** Why the file can't be the photo, or null when it can. */
  function findProblem(file: File): string | null {
    if (!PHOTO_TYPES.includes(file.type)) {
      return t("photo.wrongType", { name: file.name });
    }
    if (file.size > MAX_PHOTO_BYTES) {
      return t("photo.tooLarge", { name: file.name, limit: formatBytes(MAX_PHOTO_BYTES) });
    }
    return null;
  }

  function savePhoto(avatarUrl: string | null, toast: string) {
    updateProfile.mutate({ avatarUrl }, { onSuccess: () => showToast(toast) });
  }

  function pick(file: File) {
    const found = findProblem(file);
    setProblem(found);
    if (found) {
      return;
    }
    uploadImage.mutate(file, { onSuccess: ({ url }) => savePhoto(url, t("photo.updated")) });
  }

  const uploadError = errorMessage(uploadImage.error, t("photo.uploadFailed"));
  const saveError = errorMessage(updateProfile.error, t("common:states.saveFailed"));
  const error = problem ?? uploadError ?? saveError;
  const busy = uploadImage.isPending || updateProfile.isPending;

  return (
    <div className="flex flex-wrap items-center gap-4">
      <Avatar {...agentAvatar(profile)} square size={PREVIEW_SIZE} standalone />
      <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <Button size="small" icon={<ImageUp className="size-4" aria-hidden="true" />} loading={busy} onClick={() => fileInputRef.current?.click()}>
            {profile.avatarUrl ? t("photo.replace") : t("photo.upload")}
          </Button>
          {profile.avatarUrl ? (
            <Button
              size="small"
              variant="ghost"
              icon={<Trash2 className="size-4" aria-hidden="true" />}
              disabled={busy}
              onClick={() => savePhoto(null, t("photo.removed"))}
            >
              {t("photo.remove")}
            </Button>
          ) : null}
        </div>
        {error ? (
          <InlineMessage tone="error">{error}</InlineMessage>
        ) : (
          <p className="text-[13px] text-muted">{t("photo.hint", { limit: formatBytes(MAX_PHOTO_BYTES) })}</p>
        )}
      </div>
      {/* Hidden: the Upload button opens the system file picker. */}
      <input
        ref={fileInputRef}
        type="file"
        accept={PHOTO_TYPES.join(",")}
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
