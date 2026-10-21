import { Outlet } from "react-router";
import { useTranslation } from "react-i18next";
import { SectionLayout } from "../../components/section-layout";

/** People: Customers and Staff sections on the left, the chosen section on the right. */
export function PeopleLayout() {
  const { t } = useTranslation("people");

  const groups = [
    {
      label: t("sections.customers"),
      links: [{ to: "/people/customers", label: t("sections.allCustomers") }],
    },
    {
      label: t("sections.staff"),
      links: [
        { to: "/people/staff/agents", label: t("sections.agents") },
        { to: "/people/staff/roles", label: t("sections.roles") },
        { to: "/people/staff/teams", label: t("sections.teams") },
      ],
    },
  ];

  return (
    <SectionLayout title={t("common:nav.people")} groups={groups}>
      <Outlet />
    </SectionLayout>
  );
}
