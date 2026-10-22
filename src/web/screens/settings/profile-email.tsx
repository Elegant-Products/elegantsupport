import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Mail } from "lucide-react";
import type { Profile } from "../../../shared/types";
import { useCancelEmailChange, useResendEmailChange } from "../../api/queries";
import { Button } from "../../components/button";
import { Callout } from "../../components/callout";
import { Panel } from "../../components/layout";
import { InlineMessage } from "../../components/states";
import { useToast } from "../../components/toast";
import { errorMessage } from "../../lib/validation";
import { EmailChangeModal } from "./profile-email-modal";

/**
 * The agent's email, which they can't edit in place: Change email sends a
 * link to the new address, and the email changes once they open it. While a
 * change waits, a note says so, with Send again and Cancel.
 */
export function ProfileEmail({ profile }: { profile: Profile }) {
  const { t } = useTranslation("profile");
  const [changing, setChanging] = useState(false);

  return (
    <Panel title={t("email.title")} description={t("email.description")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[13px] font-medium text-ink">{t("email.label")}</span>
          <span className="truncate text-sm text-text">{profile.email}</span>
        </div>
        <Button icon={<Mail className="size-4" aria-hidden="true" />} onClick={() => setChanging(true)}>
          {t("email.change")}
        </Button>
      </div>
      {profile.pendingEmail ? <PendingEmailChange currentEmail={profile.email} pendingEmail={profile.pendingEmail} /> : null}
      <EmailChangeModal open={changing} onClose={() => setChanging(false)} />
    </Panel>
  );
}

function PendingEmailChange({ currentEmail, pendingEmail }: { currentEmail: string; pendingEmail: string }) {
  const { t } = useTranslation("profile");
  const { showToast } = useToast();
  const resend = useResendEmailChange();
  const cancel = useCancelEmailChange();

  const error = errorMessage(resend.error ?? cancel.error, t("common:states.saveFailed"));

  return (
    <Callout tone="info" title={t("email.pendingTitle")}>
      <div className="flex flex-col gap-3">
        <p>{t("email.pendingBody", { pending: pendingEmail, current: currentEmail })}</p>
        <div className="flex flex-wrap gap-2">
          <Button
            size="small"
            loading={resend.isPending}
            disabled={cancel.isPending}
            onClick={() => resend.mutate(undefined, { onSuccess: () => showToast(t("email.resent", { email: pendingEmail })) })}
          >
            {t("email.resend")}
          </Button>
          <Button
            size="small"
            variant="ghost"
            loading={cancel.isPending}
            disabled={resend.isPending}
            onClick={() => cancel.mutate(undefined, { onSuccess: () => showToast(t("email.cancelled")) })}
          >
            {t("email.cancel")}
          </Button>
        </div>
        {error ? <InlineMessage tone="error">{error}</InlineMessage> : null}
      </div>
    </Callout>
  );
}
