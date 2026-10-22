/**
 * Cloud edition screens: billing, importers, integrations, custom domain,
 * data region, reports, sign-up, multiple workspaces and custom roles. They register through src/web/extensions.ts
 * and move to the private elegantsupport-cloud repo before launch.
 */
import { BarChart3, CreditCard, Globe, Plug, Upload } from "lucide-react";
import {
  registerCommand,
  registerNavItem,
  registerRoute,
  registerSettingsGroup,
  registerSettingsSection,
  registerSetupStep,
  registerShortcutAction,
  registerSlot,
  registerTrashKind,
  setSidebarHeader,
} from "../extensions";
import { CreateWorkspacePage } from "./create-workspace";
import { WorkspaceSwitcher } from "./workspace-switcher";
import { BillingSettings } from "./billing";
import { CreateRoleButton, CustomRoleActions } from "./custom-roles";
import { customRoleTrash } from "./custom-role-trash";
import { DomainSettings, HelpCentreDomainLink } from "./domain";
import { ImportSettings } from "./import";
import { IntegrationsSettings } from "./integrations";
import { ReportsPage } from "./reports";
import { SignUpPage } from "./sign-up";
import { usePlanChosen } from "./queries";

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

registerSettingsGroup({ id: "account", labelKey: "settings:groups.account", order: 30 });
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

// Custom roles: created, edited and moved to Trash on People → Staff → Roles. The open app lists and assigns them like any role.
registerSlot("people.roles.actions", CreateRoleButton);
registerSlot("people.customRole.actions", CustomRoleActions);
registerTrashKind(customRoleTrash);

// The help centre's address follows the custom domain, so Settings → Help centre points here to change it.
registerSlot("settings.helpCentre.address", HelpCentreDomainLink);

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

// The setup checklist's last step during the free trial.
registerSetupStep({
  id: "choosePlan",
  titleKey: "cloud:setup.choosePlan.title",
  descriptionKey: "cloud:setup.choosePlan.description",
  path: "/settings/billing",
  icon: CreditCard,
  order: 70,
  useDone: usePlanChosen,
});
