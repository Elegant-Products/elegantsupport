import { useTranslation } from "react-i18next";
import { Check, Minus } from "lucide-react";
import type { Permission } from "../../../../shared/types";
import { getPermissions } from "../../../extensions";

/** Every registered permission with a ✓ when it's in `allowed` and a — when it isn't. */
export function PermissionList({ allowed, label }: { allowed: Permission[]; label: string }) {
  const { t } = useTranslation("people");

  return (
    <ul aria-label={label} className="flex flex-col gap-2">
      {getPermissions().map((display) => (
        <PermissionItem key={display.permission} label={t(display.labelKey)} isAllowed={allowed.includes(display.permission)} />
      ))}
    </ul>
  );
}

function PermissionItem({ label, isAllowed }: { label: string; isAllowed: boolean }) {
  const { t } = useTranslation("people");

  if (isAllowed) {
    return (
      <li className="flex items-start gap-2 text-[13px] text-ink">
        <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
        <span>
          {label}
          <span className="sr-only">: {t("roles.allowed")}</span>
        </span>
      </li>
    );
  }
  return (
    <li className="flex items-start gap-2 text-[13px] text-muted">
      <Minus className="mt-0.5 size-4 shrink-0 text-faint" aria-hidden="true" />
      <span>
        {label}
        <span className="sr-only">: {t("roles.notAllowed")}</span>
      </span>
    </li>
  );
}
