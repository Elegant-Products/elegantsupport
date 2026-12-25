import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { fillSignature } from "../../../shared/signature";
import { useProfile, useWorkspace } from "../../api/queries";
import { FormattedText } from "../../components/formatted-text";

const PROFILE_PATH = "/settings/profile";

/**
 * The signature the server will add to an email reply, inside the reply box
 * under the text. It looks the way it does in the sent message, with a link to
 * change it. Shown only for replies that go by email.
 */
export function SignaturePreview() {
  const { t } = useTranslation("profile");
  const profile = useProfile();
  const workspace = useWorkspace();

  // The signature still goes out; the box just can't show it.
  if (profile.isError || workspace.isError) {
    return <span>{t("signature.composer.unknown")}</span>;
  }
  if (!profile.data || !workspace.data) {
    return null;
  }
  if (profile.data.signature === "") {
    return (
      <span>
        {t("signature.composer.none")}{" "}
        <Link to={PROFILE_PATH} className="font-medium text-brand-ink hover:underline">
          {t("signature.composer.add")}
        </Link>
      </span>
    );
  }
  const filled = fillSignature(profile.data.signature, { agentName: profile.data.name, jobTitle: profile.data.jobTitle, workspaceName: workspace.data.name });
  return (
    <div className="flex items-start justify-between gap-3 border-t border-line pt-2.5">
      <FormattedText markdown={filled} className="min-w-0 text-[13px]" />
      <Link to={PROFILE_PATH} className="shrink-0 font-medium text-brand-ink hover:underline">
        {t("signature.composer.edit")}
      </Link>
    </div>
  );
}
