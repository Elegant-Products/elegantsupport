import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import type { CustomerLicence } from "../../../../shared/types";
import { Badge } from "../../../components/badges";

const statusTones = { active: "success", expired: "warn", refunded: "neutral" } as const;

export function LicenceBadge({ status }: { status: CustomerLicence["status"] }) {
  const { t } = useTranslation("customers");
  return <Badge tone={statusTones[status]}>{t(`licence.status.${status}`)}</Badge>;
}

/** "FluentCart", "Easy Digital Downloads", … */
export function licenceSourceName(source: CustomerLicence["source"], t: TFunction): string {
  return t(`customers:licence.sources.${source}`);
}
