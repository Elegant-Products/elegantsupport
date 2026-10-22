import { useTranslation } from "react-i18next";
import { KeyRound } from "lucide-react";
import type { CustomerLicence } from "../../../shared/types";
import { useCustomer } from "../../api/queries";
import { PropertyList, PropertyTextRow } from "../../components/property-list";
import { SidebarCard, SidebarCardFootnote, SidebarCardText } from "../../components/sidebar-card";
import { SectionError, Skeleton } from "../../components/states";
import { formatDate } from "../../lib/format";
import { LicenceBadge, licenceSourceName } from "../people/customers/licence-badge";

/** The customer's licence from the store integration (FluentCart, EDD…), with its status at the end of the heading. */
export function LicenceCard({ customerId }: { customerId: string }) {
  const { t } = useTranslation("inbox");
  const customer = useCustomer(customerId);
  const title = t("details.licence");
  const icon = <KeyRound className="size-4" />;

  if (customer.isPending) {
    return (
      <SidebarCard title={title} icon={icon}>
        <div className="px-2.5 pb-3" aria-busy="true">
          <Skeleton className="h-16 w-full" />
        </div>
      </SidebarCard>
    );
  }
  if (customer.isError || !customer.data) {
    return <SectionError what={title} onRetry={() => void customer.refetch()} retrying={customer.isFetching} />;
  }

  const licence = customer.data.licence;
  if (!licence) {
    return (
      <SidebarCard title={title} icon={icon}>
        <SidebarCardText>{t("details.noLicence")}</SidebarCardText>
      </SidebarCard>
    );
  }
  return (
    <SidebarCard title={title} icon={icon} action={<LicenceBadge status={licence.status} />}>
      <LicenceRows licence={licence} />
    </SidebarCard>
  );
}

function LicenceRows({ licence }: { licence: CustomerLicence }) {
  const { t } = useTranslation("inbox");
  let renews = "–";
  if (licence.renewsAt) {
    renews = formatDate(licence.renewsAt);
  }

  return (
    <>
      <PropertyList>
        <PropertyTextRow label={t("details.product")} value={licence.product} />
        <PropertyTextRow label={t("details.plan")} value={licence.plan} />
        <PropertyTextRow label={t("details.sites")} value={licence.sites} />
        <PropertyTextRow label={t("details.renews")} value={renews} />
      </PropertyList>
      <SidebarCardFootnote>{t("details.licenceFrom", { source: licenceSourceName(licence.source, t) })}</SidebarCardFootnote>
    </>
  );
}
