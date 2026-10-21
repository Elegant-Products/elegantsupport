import { useLocation } from "react-router";
import { useTranslation } from "react-i18next";
import { Headset, UserRound } from "lucide-react";
import { Subnav, SubnavLink } from "../../shell/subnav";

/** Customers and Staff, shown under People in the app sidebar while People is open. */
export function PeopleSubnav() {
  const { t } = useTranslation("people");
  const { pathname } = useLocation();

  return (
    <Subnav>
      <div className="flex flex-col gap-px">
        <SubnavLink to="/people/customers" active={pathname.startsWith("/people/customers")}>
          <UserRound className="size-3.5 shrink-0 opacity-80" />
          <span className="flex-1 truncate">{t("subnav.customers")}</span>
        </SubnavLink>
        <SubnavLink to="/people/staff" active={pathname.startsWith("/people/staff")}>
          <Headset className="size-3.5 shrink-0 opacity-80" />
          <span className="flex-1 truncate">{t("subnav.staff")}</span>
        </SubnavLink>
      </div>
    </Subnav>
  );
}
