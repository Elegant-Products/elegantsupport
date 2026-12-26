import {
  AlarmClock,
  Frown,
  AtSign,
  BookOpen,
  Headset,
  Inbox,
  KeyRound,
  Keyboard,
  Mail,
  MessageCircle,
  MessageSquareText,
  MessagesSquare,
  Moon,
  PanelLeft,
  RotateCcw,
  Settings,
  SquarePen,
  Tag,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  Webhook,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import {
  registerCommand,
  registerNavItem,
  type CommandContext,
  registerNotificationKind,
  registerPermission,
  registerRoute,
  registerSettingsGroup,
  registerSettingsSection,
  registerSetupStep,
  registerShortcutAction,
  registerTrashKind,
} from "./extensions";
import { WorkspaceSettings } from "./screens/settings/workspace";
import { MailboxSettings } from "./screens/settings/mailboxes";
import { TagSettings } from "./screens/settings/tags";
import { SavedReplySettings } from "./screens/settings/saved-replies";
import { AiTeammateSettings } from "./screens/settings/ai-teammate";
import { FluentCartSettingsPage } from "./screens/settings/fluentcart";
import { ApiAndMcpSettings } from "./screens/settings/api-and-mcp";
import { WebhookSettings } from "./screens/settings/webhooks";
import { DataExportSettings } from "./screens/settings/data-export";
import { webhookEndpointTrash } from "./screens/settings/webhook-trash";
import { InboxSubnav } from "./screens/inbox/inbox-subnav";
import { AppearanceSettings } from "./screens/settings/appearance";
import { BrandingSettings } from "./screens/settings/branding";
import { WidgetSettingsPage } from "./screens/settings/widget";
import { KeyboardShortcutSettings } from "./screens/settings/keyboard-shortcuts";
import { ProfileSettings } from "./screens/settings/profile";
import { NotificationSettings } from "./screens/settings/notification-settings";
import { SatisfactionSettingsPage } from "./screens/settings/satisfaction";
import { HelpCentreSettingsPage } from "./help-centre/settings-page";
import { inboxViews } from "./screens/inbox/links";
import { AutomationSettings } from "./screens/settings/automations/automations-page";
import { automationRuleTrash } from "./screens/settings/automations/rule-trash";
import type { NotificationKind, Permission } from "../shared/types";
import { agentTrash, articleTrash, conversationTrash, customerTrash, savedReplyTrash, tagTrash, teamTrash } from "./trash/core-kinds";
import { coreSetupSteps } from "./setup/core-steps";
import { SetupPage } from "./setup/setup-page";

/** The open-source app's own navigation and settings sections. */

registerNavItem({ id: "inbox", labelKey: "common:nav.inbox", path: "/inbox", icon: Inbox, order: 10, subnav: InboxSubnav, shortcutId: "nav.inbox" });
registerNavItem({ id: "people", labelKey: "common:nav.people", path: "/people", icon: Users, order: 20, shortcutId: "nav.people" });
registerNavItem({ id: "kb", labelKey: "common:nav.knowledgeBase", path: "/kb", icon: BookOpen, order: 30, shortcutId: "nav.kb" });
registerNavItem({ id: "trash", labelKey: "common:nav.trash", path: "/trash", icon: Trash2, order: 80, shortcutId: "nav.trash" });
registerNavItem({ id: "settings", labelKey: "common:nav.settings", path: "/settings", icon: Settings, order: 90, shortcutId: "nav.settings" });

registerSettingsGroup({ id: "workspace", labelKey: "settings:groups.workspace", order: 10 });
registerSettingsGroup({ id: "integrations", labelKey: "settings:groups.integrations", order: 15 });
registerSettingsGroup({ id: "personal", labelKey: "appearance:group", order: 20 });

registerSettingsSection({
  id: "workspace",
  permission: "manageSettings",
  labelKey: "settings:nav.workspace",
  path: "workspace",
  group: "workspace",
  element: <WorkspaceSettings />,
  order: 10,
});
registerSettingsSection({
  id: "mailboxes",
  permission: "manageSettings",
  labelKey: "settings:nav.mailboxes",
  path: "mailboxes",
  group: "workspace",
  element: <MailboxSettings />,
  order: 20,
});
// The public help centre's settings. The help centre itself is at /help (app.tsx).
registerSettingsSection({
  id: "help-centre",
  permission: "manageSettings",
  labelKey: "helpCentre:settings.nav",
  path: "help-centre",
  group: "workspace",
  element: <HelpCentreSettingsPage />,
  order: 23,
});
registerSettingsSection({
  id: "widget",
  permission: "manageSettings",
  labelKey: "settings:nav.widget",
  path: "widget",
  group: "workspace",
  element: <WidgetSettingsPage />,
  order: 25,
});
registerSettingsSection({
  id: "tags",
  permission: "workTickets",
  labelKey: "settings:nav.tags",
  path: "tags",
  group: "workspace",
  element: <TagSettings />,
  order: 40,
});
registerSettingsSection({
  id: "saved-replies",
  permission: "workTickets",
  labelKey: "settings:nav.savedReplies",
  path: "saved-replies",
  group: "workspace",
  element: <SavedReplySettings />,
  order: 50,
});
// Satisfaction ratings: asking customers to rate a conversation, and the score on its thread.
registerSettingsSection({
  id: "satisfaction",
  permission: "manageSettings",
  labelKey: "satisfaction:nav",
  path: "satisfaction",
  group: "workspace",
  element: <SatisfactionSettingsPage />,
  order: 55,
});
// Automations: rules, auto-close and business hours.
registerSettingsSection({
  id: "automations",
  permission: "manageSettings",
  labelKey: "automations:nav",
  path: "automations",
  group: "workspace",
  element: <AutomationSettings />,
  order: 52,
});
registerSettingsSection({
  id: "ai",
  permission: "manageSettings",
  labelKey: "settings:nav.aiTeammate",
  path: "ai",
  group: "workspace",
  element: <AiTeammateSettings />,
  order: 60,
});
registerSettingsSection({
  id: "api",
  permission: "manageSettings",
  labelKey: "settings:nav.apiAndMcp",
  path: "api",
  group: "workspace",
  element: <ApiAndMcpSettings />,
  order: 70,
});
// Stores whose purchases show beside each customer's tickets. FluentCart is the first.
registerSettingsSection({
  id: "fluentcart",
  permission: "manageSettings",
  labelKey: "stores:fluentCart.nav",
  path: "fluentcart",
  group: "integrations",
  element: <FluentCartSettingsPage />,
  order: 10,
});
// Profile comes first in the personal group.
registerSettingsSection({ id: "profile", labelKey: "profile:nav", path: "profile", group: "personal", element: <ProfileSettings />, order: 5 });
registerSettingsSection({
  id: "notifications",
  labelKey: "notification-settings:nav",
  path: "notifications",
  group: "personal",
  element: <NotificationSettings />,
  order: 15,
});
// Webhooks: their own section beside API and MCP, since each endpoint carries a delivery log.
registerSettingsSection({
  id: "webhooks",
  permission: "manageSettings",
  labelKey: "webhooks:nav",
  path: "webhooks",
  group: "workspace",
  element: <WebhookSettings />,
  order: 75,
});
// Export data: everything the workspace holds, as a ZIP to download.
registerSettingsSection({
  id: "export",
  permission: "exportData",
  labelKey: "data-export:nav",
  path: "export",
  group: "workspace",
  element: <DataExportSettings />,
  order: 80,
});
registerSettingsSection({ id: "appearance", labelKey: "appearance:nav", path: "appearance", group: "personal", element: <AppearanceSettings />, order: 10 });
registerSettingsSection({
  id: "branding",
  permission: "manageSettings",
  labelKey: "settings:nav.branding",
  path: "branding",
  group: "workspace",
  element: <BrandingSettings />,
  order: 15,
});
registerSettingsSection({
  id: "shortcuts",
  labelKey: "shortcuts:nav",
  path: "shortcuts",
  group: "personal",
  element: <KeyboardShortcutSettings />,
  order: 20,
});

// ---------- Keyboard shortcuts ----------

/** Registers one shortcut action; its strings live in shortcuts.json under actions.<id>. */
function coreShortcut(id: string, category: string, defaultCombo: string, order: number, path?: string) {
  registerShortcutAction({
    id,
    labelKey: `shortcuts:actions.${id}.label`,
    descriptionKey: `shortcuts:actions.${id}.description`,
    categoryKey: `shortcuts:categories.${category}`,
    defaultCombo,
    order,
    path,
  });
}

coreShortcut("global.search", "global", "mod+k", 10);
coreShortcut("global.shortcuts", "global", "mod+/", 20);
coreShortcut("global.toggleTheme", "global", "shift+d", 30);
coreShortcut("global.toggleAvailability", "global", "shift+o", 40);
coreShortcut("global.toggleSidebar", "global", "shift+s", 50);
coreShortcut("nav.inbox", "navigation", "shift+i", 110, "/inbox");
coreShortcut("nav.people", "navigation", "shift+c", 120, "/people");
coreShortcut("nav.kb", "navigation", "shift+k", 130, "/kb");
coreShortcut("nav.trash", "navigation", "shift+t", 180, "/trash");
coreShortcut("nav.settings", "navigation", "shift+g", 190, "/settings");
coreShortcut("create.conversation", "create", "shift+e", 205, "/inbox/new");
coreShortcut("create.article", "create", "shift+n", 210, "/kb/articles/new");
coreShortcut("ticket.focusReply", "ticket", "/", 310);
coreShortcut("ticket.send", "ticket", "mod+enter", 320);
coreShortcut("ticket.close", "ticket", "shift+x", 330);
coreShortcut("ticket.assignToMe", "ticket", "shift+m", 340);
coreShortcut("ticket.next", "ticket", "alt+arrowdown", 350);
coreShortcut("ticket.previous", "ticket", "alt+arrowup", 360);
coreShortcut("chat.accept", "liveChat", "shift+a", 410);
// Selecting tickets in the list for bulk actions
coreShortcut("list.select", "list", "shift+space", 370);
coreShortcut("list.extendDown", "list", "shift+arrowdown", 380);
coreShortcut("list.extendUp", "list", "shift+arrowup", 390);

// ---------- Command palette quick actions ----------
// Every settings section is added to the palette by itself; these are the rest.

function goTo(id: string, icon: LucideIcon, path: string, order: number, shortcutId?: string) {
  registerCommand({
    id,
    titleKey: `search:commands.${id}`,
    keywordsKey: `search:keywords.${id}`,
    icon,
    target: { kind: "navigate", path },
    shortcutId,
    order,
  });
}

goTo("inbox", Inbox, "/inbox", 10, "nav.inbox");
let viewOrder = 11;
for (const view of inboxViews) {
  goTo(`inboxViews.${view}`, Inbox, `/inbox/${view}`, viewOrder);
  viewOrder += 1;
}
goTo("customers", Users, "/people/customers", 20, "nav.people");
goTo("staff", Headset, "/people/staff/agents", 21);
goTo("knowledgeBase", BookOpen, "/kb", 30, "nav.kb");
goTo("trash", Trash2, "/trash", 80, "nav.trash");
goTo("settings", Settings, "/settings", 90, "nav.settings");

goTo("newConversation", SquarePen, "/inbox/new", 105, "create.conversation");
goTo("newArticle", BookOpen, "/kb/articles/new", 110, "create.article");
goTo("newSavedReply", MessageSquareText, "/settings/saved-replies?new=1", 120);
goTo("newTag", Tag, "/settings/tags?new=1", 130);
goTo("inviteTeammate", UserPlus, "/people/staff/agents?new=1", 140);
goTo("addMailbox", Mail, "/settings/mailboxes?new=1", 150);
goTo("createApiKey", KeyRound, "/settings/api?new=1", 160);
goTo("newRule", Workflow, "/settings/automations?new=1", 170);
goTo("addWebhookEndpoint", Webhook, "/settings/webhooks?new=1", 180);

registerCommand({
  id: "toggleTheme",
  titleKey: "search:commands.toggleTheme",
  keywordsKey: "search:keywords.toggleTheme",
  icon: Moon,
  target: { kind: "shortcut", actionId: "global.toggleTheme" },
  shortcutId: "global.toggleTheme",
  order: 210,
});

/** Says what choosing the command will do. */
function sidebarCommandTitleKey(context: CommandContext): string {
  if (context.sidebarCollapsed) {
    return "common:sidebar.expand";
  }
  return "common:sidebar.collapse";
}

registerCommand({
  id: "toggleSidebar",
  titleKey: sidebarCommandTitleKey,
  keywordsKey: "search:keywords.toggleSidebar",
  icon: PanelLeft,
  target: { kind: "shortcut", actionId: "global.toggleSidebar" },
  shortcutId: "global.toggleSidebar",
  order: 215,
});

registerCommand({
  id: "shortcuts",
  titleKey: "search:commands.shortcuts",
  keywordsKey: "search:keywords.shortcuts",
  icon: Keyboard,
  target: { kind: "shortcut", actionId: "global.shortcuts" },
  shortcutId: "global.shortcuts",
  order: 220,
});

// ---------- Notification kinds ----------

/** Registers one notification kind; its strings live in notification-settings.json under kinds.<kind>. */
function coreNotificationKind(kind: NotificationKind, icon: LucideIcon, order: number) {
  registerNotificationKind({
    kind,
    icon,
    labelKey: `notification-settings:kinds.${kind}.label`,
    descriptionKey: `notification-settings:kinds.${kind}.description`,
    order,
  });
}

coreNotificationKind("chat_started", MessagesSquare, 10);
coreNotificationKind("customer_message", MessageCircle, 20);
coreNotificationKind("ticket_assigned", UserCheck, 30);
coreNotificationKind("mention", AtSign, 40);
coreNotificationKind("ticket_reopened", RotateCcw, 50);
coreNotificationKind("snooze_ended", AlarmClock, 60);
coreNotificationKind("rating_bad", Frown, 70);

// ---------- Permissions ----------

/** Registers one of the open app's permissions; its strings live in people.json under permissions.<permission> and permissionDescriptions.<permission>. */
function corePermission(permission: Permission, order: number) {
  registerPermission({
    permission,
    labelKey: `people:permissions.${permission}`,
    descriptionKey: `people:permissionDescriptions.${permission}`,
    order,
  });
}

corePermission("manageTeam", 10);
corePermission("manageSettings", 20);
corePermission("editKnowledgeBase", 30);
corePermission("workTickets", 40);
corePermission("deleteTickets", 50);
corePermission("changeLicences", 45);
corePermission("exportData", 60);

// ---------- Trash ----------

registerTrashKind(conversationTrash);
registerTrashKind(articleTrash);
registerTrashKind(savedReplyTrash);
registerTrashKind(customerTrash);
registerTrashKind(tagTrash);
registerTrashKind(teamTrash);
registerTrashKind(agentTrash);
registerTrashKind(webhookEndpointTrash);

// ---------- Setup checklist ----------

for (const step of coreSetupSteps) {
  registerSetupStep(step);
}
registerRoute({ path: "/setup", element: <SetupPage />, insideShell: true });
registerTrashKind(automationRuleTrash);
