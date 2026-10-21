/**
 * Cloud edition screens: billing, importers, integrations, custom domain,
 * data region, reports and sign-up. They register through src/web/extensions.ts
 * and move to the private elegantsupport-cloud repo before launch.
 */
import { BarChart3 } from "lucide-react";
import { registerNavItem, registerRoute, registerSettingsSection, registerShortcutAction } from "../extensions";
import { BillingSettings } from "./billing";
import { DomainSettings } from "./domain";
import { ImportSettings } from "./import";
import { IntegrationsSettings } from "./integrations";
import { ReportsPage } from "./reports";
import { SignUpPage } from "./sign-up";

registerNavItem({ id: "reports", labelKey: "common:nav.reports", path: "/reports", icon: BarChart3, order: 40, shortcutId: "nav.reports" });
registerShortcutAction({
  id: "nav.reports",
  labelKey: "cloud:shortcuts.reports.label",
  descriptionKey: "cloud:shortcuts.reports.description",
  categoryKey: "shortcuts:categories.navigation",
  defaultCombo: "shift+r",
  order: 140,
  path: "/reports",
});
registerRoute({ path: "/reports", element: <ReportsPage />, insideShell: true });

registerSettingsSection({
  id: "billing",
  labelKey: "cloud:settings.billing",
  path: "billing",
  group: "account",
  element: <BillingSettings />,
  order: 10,
});
registerSettingsSection({
  id: "import",
  labelKey: "cloud:settings.import",
  path: "import",
  group: "account",
  element: <ImportSettings />,
  order: 20,
});
registerSettingsSection({
  id: "integrations",
  labelKey: "cloud:settings.integrations",
  path: "integrations",
  group: "account",
  element: <IntegrationsSettings />,
  order: 30,
});
registerSettingsSection({
  id: "domain",
  labelKey: "cloud:settings.domain",
  path: "domain",
  group: "account",
  element: <DomainSettings />,
  order: 40,
});

registerRoute({ path: "/sign-up", element: <SignUpPage />, insideShell: false });
