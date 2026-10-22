import { useParams } from "react-router";
import { useTranslation } from "react-i18next";
import { useConfirmEmailChange, useEmailChangeLink } from "../../api/queries";
import { Button, ButtonLink } from "../../components/button";
import { InlineMessage } from "../../components/states";
import { errorMessage, isNotFound } from "../../lib/validation";
import { BackToSignIn, LinkErrorCard, LinkLoadingCard } from "./account-link-states";
import { AuthCard } from "./auth-card";
import { handOverEmail } from "./email-handoff";

/**
 * Opened from the email sent to a new address: confirms it becomes the account's
 * email. It asks for a click rather than confirming on load, so a mail scanner that
 * opens links can't confirm it. This page sits outside the app frame.
 */
export function ConfirmEmailPage() {
  const { t } = useTranslation("account");
  const { token = "" } = useParams();
  const link = useEmailChangeLink(token);

  if (link.isPending) {
    return <LinkLoadingCard title={t("confirmEmail.title")} />;
  }
  if (link.isError) {
    if (isNotFound(link.error)) {
      return <InvalidLinkCard />;
    }
    return <LinkErrorCard title={t("confirmEmail.title")} what={t("confirmEmail.what")} onRetry={() => void link.refetch()} retrying={link.isFetching} />;
  }
  if (link.data.status === "expired") {
    return <ExpiredLinkCard />;
  }
  return <ConfirmCard token={token} newEmail={link.data.newEmail} />;
}

function ConfirmCard({ token, newEmail }: { token: string; newEmail: string }) {
  const { t } = useTranslation("account");
  const confirm = useConfirmEmailChange();

  if (confirm.isSuccess) {
    return (
      <AuthCard title={t("confirmEmail.doneTitle")} description={t("confirmEmail.doneDescription", { email: newEmail })}>
        <ButtonLink to="/sign-in" state={handOverEmail(newEmail)} variant="primary" className="w-full">
          {t("signIn")}
        </ButtonLink>
      </AuthCard>
    );
  }

  return (
    <AuthCard title={t("confirmEmail.title")} description={t("confirmEmail.description", { email: newEmail })}>
      {confirm.isError ? <InlineMessage tone="error">{errorMessage(confirm.error, t("confirmEmail.failed"))}</InlineMessage> : null}
      <Button variant="primary" loading={confirm.isPending} className="w-full" onClick={() => confirm.mutate(token)}>
        {t("confirmEmail.submit")}
      </Button>
      <BackToSignIn />
    </AuthCard>
  );
}

function ExpiredLinkCard() {
  const { t } = useTranslation("account");
  return (
    <AuthCard title={t("confirmEmail.expiredTitle")} description={t("confirmEmail.expiredDescription")}>
      <BackToSignIn />
    </AuthCard>
  );
}

function InvalidLinkCard() {
  const { t } = useTranslation("account");
  return (
    <AuthCard title={t("confirmEmail.invalidTitle")} description={t("confirmEmail.invalidDescription")}>
      <BackToSignIn />
    </AuthCard>
  );
}
