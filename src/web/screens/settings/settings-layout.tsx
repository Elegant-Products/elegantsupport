import { NavLink, Outlet } from "react-router";
import { useTranslation } from "react-i18next";
import { getSettingsSections, type SettingsSection } from "../../extensions";
import { cx } from "../../lib/cx";

/** Settings: a section list on the left, the chosen section on the right. */
export function SettingsLayout() {
  const { t } = useTranslation("settings");
  const sections = getSettingsSections();
  const workspaceSections = sections.filter((section) => section.group === "workspace");
  const personalSections = sections.filter((section) => section.group === "personal");
  const accountSections = sections.filter((section) => section.group === "account");

  return (
    <div className="mx-auto flex max-w-6xl gap-8 px-6 py-6 max-md:flex-col max-md:gap-4 max-md:px-4">
      <nav aria-label={t("title")} className="flex w-52 shrink-0 flex-col gap-4 max-md:w-full">
        <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
        <SectionGroup label={t("groups.workspace")} sections={workspaceSections} />
        {personalSections.length > 0 ? <SectionGroup label={t("appearance:group")} sections={personalSections} /> : null}
        {accountSections.length > 0 ? <SectionGroup label={t("groups.account")} sections={accountSections} /> : null}
      </nav>
      <div className="min-w-0 flex-1">
        <Outlet />
      </div>
    </div>
  );
}

function SectionGroup({ label, sections }: { label: string; sections: SettingsSection[] }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-0.5">
      <p className="px-2.5 pb-1 text-xs font-medium text-muted">{label}</p>
      <div className="flex flex-col gap-0.5 max-md:flex-row max-md:flex-wrap">
        {sections.map((section) => (
          <NavLink
            key={section.id}
            to={`/settings/${section.path}`}
            className={({ isActive }) =>
              cx(
                "flex h-8 items-center rounded-md px-2.5 text-[13px] font-medium transition-colors",
                isActive ? "bg-brand-50 text-brand-ink" : "text-text hover:bg-sunken",
              )
            }
          >
            {t(section.labelKey)}
          </NavLink>
        ))}
      </div>
    </div>
  );
}
