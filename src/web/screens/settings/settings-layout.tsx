import { Outlet } from "react-router";
import { useTranslation } from "react-i18next";
import { getSettingsSections, type SettingsSection } from "../../extensions";
import { SectionLayout, type SectionLink } from "../../components/section-layout";

/** Settings: a section list on the left, the chosen section on the right. */
export function SettingsLayout() {
  const { t } = useTranslation("settings");
  const sections = getSettingsSections();

  function linksFor(group: SettingsSection["group"]): SectionLink[] {
    const links: SectionLink[] = [];
    for (const section of sections) {
      if (section.group === group) {
        links.push({ to: `/settings/${section.path}`, label: t(section.labelKey) });
      }
    }
    return links;
  }

  const groups = [
    { label: t("groups.workspace"), links: linksFor("workspace") },
    { label: t("appearance:group"), links: linksFor("personal") },
    { label: t("groups.account"), links: linksFor("account") },
  ];

  return (
    <SectionLayout title={t("title")} groups={groups}>
      <Outlet />
    </SectionLayout>
  );
}
