import { useTranslation } from "react-i18next";
import { Check, Circle } from "lucide-react";
import { checkPasswordRules, MIN_PASSWORD_LENGTH } from "../../../shared/passwords";

/** The new-password rules under a password field, each ticked off as it is met. */
export function PasswordRules({ password }: { password: string }) {
  const { t } = useTranslation("account");
  const rules = checkPasswordRules(password);

  return (
    <ul aria-label={t("passwordRules.label")} className="flex flex-col gap-1">
      {rules.map((rule) => {
        const textColour = rule.met ? "text-success" : "text-muted";
        return (
          <li key={rule.id} className={`flex items-center gap-2 text-[13px] ${textColour}`}>
            {rule.met ? <Check className="size-4" aria-hidden="true" /> : <Circle className="size-4" aria-hidden="true" />}
            {t(`passwordRules.${rule.id}`, { min: MIN_PASSWORD_LENGTH })}
            <span className="sr-only">{rule.met ? t("passwordRules.met") : t("passwordRules.notMet")}</span>
          </li>
        );
      })}
    </ul>
  );
}
