import { useTranslation } from "react-i18next";
import { SectionPage } from "../../../components/section-layout";
import { BusinessHoursSection } from "./business-hours-panel";

/** Settings → Automations: rules that act on conversations, auto-close, and business hours. Each part loads and saves on its own. */
export function AutomationSettings() {
  const { t } = useTranslation("automations");
  return (
    <SectionPage title={t("nav")} description={t("description")}>
      <BusinessHoursSection />
    </SectionPage>
  );
}
