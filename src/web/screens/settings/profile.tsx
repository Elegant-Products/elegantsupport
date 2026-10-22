import { useTranslation } from "react-i18next";
import { useProfile } from "../../api/queries";
import { LoadingCard } from "../../components/layout";
import { SectionPage } from "../../components/section-layout";
import { SectionError } from "../../components/states";
import { ProfileDetails } from "./profile-details";
import { ProfileEmail } from "./profile-email";
import { ProfilePassword } from "./profile-password";
import { ProfileSignature } from "./profile-signature";

/** Settings → You → Profile: how the agent appears to customers and teammates, their email, email signature and password. */
export function ProfileSettings() {
  const { t } = useTranslation("profile");
  const profile = useProfile();

  return (
    <SectionPage title={t("title")} description={t("description")}>
      {profile.isPending ? <LoadingCard rows={4} /> : null}
      {profile.isError ? <SectionError what={t("what")} onRetry={() => void profile.refetch()} retrying={profile.isFetching} /> : null}
      {profile.data ? (
        <>
          <ProfileDetails profile={profile.data} />
          <ProfileEmail profile={profile.data} />
          <ProfileSignature profile={profile.data} />
        </>
      ) : null}
      {/* Changing the password needs nothing from the profile, so it works even when the profile didn't load. */}
      <ProfilePassword />
    </SectionPage>
  );
}
