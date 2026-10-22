import { Outlet } from "react-router";
import { useTranslation } from "react-i18next";
import { getSettingsGroups, getSettingsSections, type SettingsGroup } from "../../extensions";
import { SectionLayout } from "../../components/section-layout";
import type { SectionGroup, SectionLink } from "../../components/section-context";

/** Settings: a section list on the left, grouped under the registered headings, and the chosen section on the right. */
export function SettingsLayout() {
  const { t } = useTranslation("settings");
  const sections = getSettingsSections();

  function linksFor(group: SettingsGroup): SectionLink[] {
    const links: SectionLink[] = [];
    for (const section of sections) {
      if (section.group === group.id) {
        links.push({ to: `/settings/${section.path}`, label: t(section.labelKey) });
      }
    }
    return links;
  }

  const groups: SectionGroup[] = [];
  for (const group of getSettingsGroups()) {
    groups.push({ label: t(group.labelKey), links: linksFor(group) });
  }

  return (
    <SectionLayout title={t("title")} groups={groups}>
      <Outlet />
    </SectionLayout>
  );
}
