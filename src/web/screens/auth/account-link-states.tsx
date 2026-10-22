import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { SectionError, SkeletonRows } from "../../components/states";
import { phoneTapHeight } from "../../components/tap-area";
import { cx } from "../../lib/cx";
import { AuthCard } from "./auth-card";

/**
 * The states a page opened from an emailed link shares: checking the link,
 * and failing to check it. Reset password and Accept invite use them.
 */

export function LinkLoadingCard({ title }: { title: string }) {
  const { t } = useTranslation("account");
  return (
    <AuthCard title={title} description={t("checkingLink")}>
      <SkeletonRows rows={2} />
    </AuthCard>
  );
}

interface LinkErrorCardProps {
  title: string;
  /** What failed to load, e.g. "Your invite". */
  what: string;
  onRetry: () => void;
  retrying: boolean;
}

export function LinkErrorCard({ title, what, onRetry, retrying }: LinkErrorCardProps) {
  const { t } = useTranslation("account");
  return (
    <AuthCard title={title} description={t("linkNotChecked")}>
      <SectionError what={what} onRetry={onRetry} retrying={retrying} />
      <BackToSignIn />
    </AuthCard>
  );
}

/** The quiet link under an account card. */
export function BackToSignIn() {
  const { t } = useTranslation("account");
  return (
    <p className="text-center text-[13px] text-muted">
      <Link to="/sign-in" className={cx("relative font-medium text-brand-ink hover:underline", phoneTapHeight)}>
        {t("backToSignIn")}
      </Link>
    </p>
  );
}
