import { Outlet } from "react-router";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../../../components/layout";
import { Tabs } from "../../../components/tabs";

/** People → Staff: the page heading and the Agents, Roles and Teams tabs above the chosen tab. */
export function StaffLayout() {
  const { t } = useTranslation("people");

  const tabs = [
    { to: "/people/staff/agents", label: t("staff.tabs.agents") },
    { to: "/people/staff/roles", label: t("staff.tabs.roles") },
    { to: "/people/staff/teams", label: t("staff.tabs.teams") },
  ];

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 p-6">
      <PageHeader title={t("staff.title")} description={t("staff.description")} />
      <Tabs label={t("staff.tabsLabel")} tabs={tabs} />
      <Outlet />
    </div>
  );
}
