import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { fillSignature } from "../../../shared/signature";
import { useProfile, useWorkspace } from "../../api/queries";
import { plainTextOf } from "../../components/formatted-text";

const PROFILE_PATH = "/settings/profile";

/**
 * One line inside the reply box, under the text, saying which signature the server will add,
 * with a link to change it. Shown only for replies that go by email.
 */
export function SignaturePreview() {
  const { t } = useTranslation("profile");
  const profile = useProfile();
  const workspace = useWorkspace();

  // The signature still goes out; the line just can't show it.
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
  const line = t("signature.composer.line", { signature: plainTextOf(filled) });
  return (
    <span className="flex min-w-0 items-baseline gap-1.5">
      {/* A narrow composer cuts the line short; hovering shows all of it. */}
      <span className="min-w-0 truncate" title={line}>
        {line}
      </span>
      <Link to={PROFILE_PATH} className="shrink-0 font-medium text-brand-ink hover:underline">
        {t("signature.composer.edit")}
      </Link>
    </span>
  );
}
