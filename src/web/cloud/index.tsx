/**
 * Cloud edition screens: billing, importers, integrations, custom domain,
 * data region, reports, sign-up, multiple workspaces and custom roles. They register through src/web/extensions.ts
 * and move to the private elegantsupport-cloud repo before launch.
 */
import { BarChart3, CreditCard, Globe, Plug, Upload } from "lucide-react";
import {
  registerCommand,
  registerNavItem,
  registerOverride,
  registerRoute,
  registerSettingsSection,
  registerShortcutAction,
  registerSlot,
  setSidebarHeader,
} from "../extensions";
import { CloudAgentRoleSelect } from "./agent-role-select";
import { CreateWorkspacePage } from "./create-workspace";
import { WorkspaceSwitcher } from "./workspace-switcher";
import { BillingSettings } from "./billing";
import { CustomRolesPanel } from "./custom-roles";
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

// Several workspaces per account: a switcher at the top of the sidebar, and a page to create one.
setSidebarHeader(WorkspaceSwitcher);
registerRoute({ path: "/workspaces/new", element: <CreateWorkspacePage />, insideShell: false });

// Custom roles, under Owner, Admin and Agent on People → Staff → Roles, and assignable on People → Staff → Agents.
registerSlot("people.roles", CustomRolesPanel);
registerOverride("people.agentRole", CloudAgentRoleSelect);

// Quick actions in the command palette.
registerCommand({
  id: "reports",
  titleKey: "cloud:commands.reports",
  keywordsKey: "cloud:keywords.reports",
  icon: BarChart3,
  target: { kind: "navigate", path: "/reports" },
  shortcutId: "nav.reports",
  order: 40,
});
registerCommand({
  id: "billing",
  titleKey: "cloud:commands.billing",
  keywordsKey: "cloud:keywords.billing",
  icon: CreditCard,
  target: { kind: "navigate", path: "/settings/billing" },
  order: 300,
});
registerCommand({
  id: "import",
  titleKey: "cloud:commands.import",
  keywordsKey: "cloud:keywords.import",
  icon: Upload,
  target: { kind: "navigate", path: "/settings/import" },
  order: 310,
});
registerCommand({
  id: "integrations",
  titleKey: "cloud:commands.integrations",
  keywordsKey: "cloud:keywords.integrations",
  icon: Plug,
  target: { kind: "navigate", path: "/settings/integrations" },
  order: 320,
});
registerCommand({
  id: "domain",
  titleKey: "cloud:commands.domain",
  keywordsKey: "cloud:keywords.domain",
  icon: Globe,
  target: { kind: "navigate", path: "/settings/domain" },
  order: 330,
});
