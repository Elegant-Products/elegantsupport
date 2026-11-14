import { Outlet } from "react-router";
import { useTranslation } from "react-i18next";
import { getSettingsGroups, type SettingsGroup } from "../../extensions";
import { useAllowedSettingsSections } from "../../lib/permissions";
import { SectionIndex } from "../../components/section-list";
import { SectionLayout } from "../../components/section-layout";
import type { SectionGroup, SectionLink } from "../../components/section-context";

/**
 * Settings: a section list on the left, grouped under the registered headings, and the chosen
 * section on the right. It lists only the sections the agent's role can open.
 */
export function SettingsLayout() {
  const { t } = useTranslation("settings");
  const sections = useAllowedSettingsSections();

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
    const links = linksFor(group);
    if (links.length > 0) {
      groups.push({ label: t(group.labelKey), links });
    }
  }

  return (
    <SectionLayout title={t("title")} groups={groups}>
      <Outlet />
    </SectionLayout>
  );
}

/** /settings: the first section the agent can open (Profile is open to everyone). */
export function SettingsIndex() {
  const sections = useAllowedSettingsSections();
  const first = sections[0]?.path ?? "profile";
  return <SectionIndex firstSection={`/settings/${first}`} />;
}
