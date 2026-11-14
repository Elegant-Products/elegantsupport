import { useParams } from "react-router";
import { useTranslation } from "react-i18next";
import type { Invite } from "../../../shared/types";
import { useInvite } from "../../api/queries";
import { ButtonLink } from "../../components/button";
import { firstName } from "../../lib/format";
import { isNotFound } from "../../lib/validation";
import { BackToSignIn, LinkErrorCard, LinkLoadingCard } from "./account-link-states";
import { AuthCard } from "./auth-card";
import { handOverEmail } from "./email-handoff";
import { InviteForm } from "./invite-form";

/**
 * Opened from an invite email: "Sara invited you to Elegant Products". A new
 * person sets their name and password; someone whose email already has an
 * account signs in. This page sits outside the app frame.
 */
export function AcceptInvitePage() {
  const { t } = useTranslation("account");
  const { token = "" } = useParams();
  const invite = useInvite(token);

  if (invite.isPending) {
    return <LinkLoadingCard title={t("invite.loadingTitle")} />;
  }
  if (invite.isError) {
    if (isNotFound(invite.error)) {
      return <InvalidInviteCard />;
    }
    return <LinkErrorCard title={t("invite.loadingTitle")} what={t("invite.what")} onRetry={() => void invite.refetch()} retrying={invite.isFetching} />;
  }
  if (invite.data.status === "expired") {
    return <ExpiredInviteCard invite={invite.data} />;
  }
  if (invite.data.status === "accepted") {
    return <AcceptedInviteCard invite={invite.data} />;
  }
  return <InviteForm token={token} invite={invite.data} />;
}

function InvalidInviteCard() {
  const { t } = useTranslation("account");
  return (
    <AuthCard title={t("invite.invalidTitle")} description={t("invite.invalidDescription")}>
      <BackToSignIn />
    </AuthCard>
  );
}

function ExpiredInviteCard({ invite }: { invite: Invite }) {
  const { t } = useTranslation("account");
  return (
    <AuthCard title={t("invite.expiredTitle")} description={t("invite.expiredDescription", { inviter: firstName(invite.inviterName) })}>
      <BackToSignIn />
    </AuthCard>
  );
}

function AcceptedInviteCard({ invite }: { invite: Invite }) {
  const { t } = useTranslation("account");
  return (
    <AuthCard title={t("invite.acceptedTitle", { workspace: invite.workspaceName })} description={t("invite.acceptedDescription")}>
      <ButtonLink to="/sign-in" state={handOverEmail(invite.email)} variant="primary" className="w-full">
        {t("signIn")}
      </ButtonLink>
    </AuthCard>
  );
}
