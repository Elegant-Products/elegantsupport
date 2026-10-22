import { useTranslation } from "react-i18next";
import { Check, Circle } from "lucide-react";
import { checkPasswordRules, MIN_PASSWORD_LENGTH } from "../../shared/password";
import { cx } from "../lib/cx";

/** The rules a new password has to meet, ticked off as the person types. Sits under the password field. */
export function PasswordRules({ password }: { password: string }) {
  const { t } = useTranslation();
  const rules = checkPasswordRules(password);

  return (
    <ul aria-label={t("passwordRules.label")} className="flex flex-col gap-1">
      {rules.map((rule) => (
        <li key={rule.id} className={cx("flex items-center gap-2 text-[13px]", rule.met ? "text-success" : "text-muted")}>
          {rule.met ? <Check className="size-4" aria-hidden="true" /> : <Circle className="size-4" aria-hidden="true" />}
          {t(`passwordRules.${rule.id}`, { min: MIN_PASSWORD_LENGTH })}
          <span className="sr-only">{rule.met ? t("passwordRules.met") : t("passwordRules.notMet")}</span>
        </li>
      ))}
    </ul>
  );
}
