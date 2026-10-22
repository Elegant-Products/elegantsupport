import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { PageFrame, PageHeader, RowList } from "../../components/layout";

/**
 * /dev/account: every page people see before they're signed in, in each of
 * its states. The reset and invite links are the mock's demo links; real
 * ones only ever arrive by email.
 */

interface AccountScreen {
  /** Its title and detail live in account.json under dev.<key> and dev.<key>Detail. */
  key: string;
  path: string;
}

const screens: AccountScreen[] = [
  { key: "signIn", path: "/sign-in" },
  { key: "forgot", path: "/forgot-password" },
  { key: "resetValid", path: "/reset-password/rst_demo" },
  { key: "resetExpired", path: "/reset-password/rst_expired" },
  { key: "inviteNew", path: "/invite/inv_jonas" },
  { key: "inviteExisting", path: "/invite/inv_priya" },
  { key: "inviteExpired", path: "/invite/inv_expired" },
  { key: "inviteUsed", path: "/invite/inv_used" },
  { key: "confirmEmail", path: "/confirm-email/eml_demo" },
  { key: "confirmEmailExpired", path: "/confirm-email/eml_expired" },
  { key: "install", path: "/install?install=new" },
  { key: "installDone", path: "/install?install=" },
];

export function AccountScreensPage() {
  const { t } = useTranslation("account");
  return (
    <PageFrame width="narrow">
      <PageHeader title={t("dev.title")} description={t("dev.description")} />
      <RowList>
        {screens.map((screen) => (
          <li key={screen.key} className="relative flex flex-col gap-0.5 px-5 py-3 hover:bg-paper">
            <Link to={screen.path} className="font-medium text-ink after:absolute after:inset-0">
              {t(`dev.${screen.key}`)}
            </Link>
            <span className="text-[13px] text-muted">{t(`dev.${screen.key}Detail`)}</span>
            <code className="font-mono text-xs text-faint">{screen.path}</code>
          </li>
        ))}
      </RowList>
      <p className="text-[13px] text-muted">{t("dev.errors")}</p>
    </PageFrame>
  );
}
