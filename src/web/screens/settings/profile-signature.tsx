import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { fillSignature, SIGNATURE_VARIABLES } from "../../../shared/signature";
import type { Profile } from "../../../shared/types";
import { useUpdateProfile, useWorkspace } from "../../api/queries";
import { Button } from "../../components/button";
import { FormattedText } from "../../components/formatted-text";
import { useLeaveGuard } from "../../components/leave-guard";
import { Panel } from "../../components/layout";
import { RichTextEditor } from "../../components/rich-text-editor";
import type { EditorVariable } from "../../components/rich-text-toolbar";
import { useToast } from "../../components/toast";
import { errorMessage } from "../../lib/validation";
import { FormFooter } from "./settings-parts";

/**
 * The email signature: a small editor with an Insert variable menu, and a
 * preview with the variables filled in, as customers will see it under a reply.
 */
export function ProfileSignature({ profile }: { profile: Profile }) {
  const { t } = useTranslation("profile");
  const { showToast } = useToast();
  const workspace = useWorkspace();
  const updateProfile = useUpdateProfile();
  const [signature, setSignature] = useState(profile.signature);
  const isDirty = signature.trim() !== profile.signature;
  const { leaveDialog } = useLeaveGuard(isDirty);

  const variables: EditorVariable[] = SIGNATURE_VARIABLES.map((variable) => ({ token: `{${variable}}`, label: t(`signature.variables.${variable}`) }));

  function submit(event: FormEvent) {
    event.preventDefault();
    const saved = signature.trim();
    updateProfile.mutate({ signature: saved }, { onSuccess: () => showToast(saved === "" ? t("signature.removed") : t("signature.saved")) });
  }

  // The workspace name only fills the preview; until it loads, its variable shows as written.
  const workspaceName = workspace.data?.name ?? "{workspace.name}";
  const filled = fillSignature(signature, { agentName: profile.name, jobTitle: profile.jobTitle, workspaceName });
  const saveError = errorMessage(updateProfile.error, t("common:states.saveFailed"));

  return (
    <Panel title={t("signature.title")} description={t("signature.description")}>
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <RichTextEditor
          compact
          label={t("signature.label")}
          hint={t("signature.hint")}
          placeholder={t("signature.placeholder")}
          variables={variables}
          value={signature}
          onChange={setSignature}
        />
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-ink">{t("signature.preview")}</span>
          <div className="rounded-control border border-line bg-paper px-4 py-3">
            {signature.trim() === "" ? (
              <p className="text-[13px] text-muted">{t("signature.previewEmpty")}</p>
            ) : (
              <FormattedText markdown={filled} className="text-sm text-text" />
            )}
          </div>
        </div>
        <FormFooter error={saveError} unsaved={isDirty}>
          <Button type="submit" variant="primary" loading={updateProfile.isPending}>
            {t("signature.save")}
          </Button>
        </FormFooter>
        {leaveDialog}
      </form>
    </Panel>
  );
}
