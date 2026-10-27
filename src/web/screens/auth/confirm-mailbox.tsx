import { useParams } from "react-router";
import { useTranslation } from "react-i18next";
import { useConfirmMailbox, useMailboxConfirmationLink } from "../../api/queries";
import { Button } from "../../components/button";
import { InlineMessage } from "../../components/states";
import { errorMessage, isNotFound } from "../../lib/validation";
import { BackToSignIn, LinkErrorCard, LinkLoadingCard } from "./account-link-states";
import { AuthCard } from "./auth-card";

/**
 * Opened from the email sent to a new mailbox's support address: confirms the
 * workspace may send replies from it. Whoever reads that inbox opens it, signed in or
 * not. It asks for a click rather than confirming on load, so a mail scanner that
 * opens links can't confirm it. This page sits outside the app frame.
 */
export function ConfirmMailboxPage() {
  const { t } = useTranslation("account");
  const { token = "" } = useParams();
  const link = useMailboxConfirmationLink(token);

  if (link.isPending) {
    return <LinkLoadingCard title={t("confirmMailbox.title")} />;
  }
  if (link.isError) {
    if (isNotFound(link.error)) {
      return <MessageCard title={t("confirmMailbox.invalidTitle")} description={t("confirmMailbox.invalidDescription")} />;
    }
    return <LinkErrorCard title={t("confirmMailbox.title")} what={t("confirmMailbox.what")} onRetry={() => void link.refetch()} retrying={link.isFetching} />;
  }
  if (link.data.status === "expired") {
    return <MessageCard title={t("confirmMailbox.expiredTitle")} description={t("confirmMailbox.expiredDescription")} />;
  }
  return <ConfirmCard token={token} supportAddress={link.data.supportAddress} workspaceName={link.data.workspaceName} />;
}

function ConfirmCard({ token, supportAddress, workspaceName }: { token: string; supportAddress: string; workspaceName: string }) {
  const { t } = useTranslation("account");
  const confirm = useConfirmMailbox();

  if (confirm.isSuccess) {
    return <MessageCard title={t("confirmMailbox.doneTitle")} description={t("confirmMailbox.doneDescription", { address: supportAddress })} />;
  }

  return (
    <AuthCard title={t("confirmMailbox.title")} description={t("confirmMailbox.description", { workspace: workspaceName, address: supportAddress })}>
      {confirm.isError ? <InlineMessage tone="error">{errorMessage(confirm.error, t("confirmMailbox.failed"))}</InlineMessage> : null}
      <Button variant="primary" loading={confirm.isPending} className="w-full" onClick={() => confirm.mutate(token)}>
        {t("confirmMailbox.submit")}
      </Button>
      <BackToSignIn />
    </AuthCard>
  );
}

function MessageCard({ title, description }: { title: string; description: string }) {
  return (
    <AuthCard title={title} description={description}>
      <BackToSignIn />
    </AuthCard>
  );
}
