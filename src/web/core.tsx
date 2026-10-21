import { BookOpen, Inbox, Settings, Users } from "lucide-react";
import { registerNavItem, registerSettingsSection, registerShortcutAction } from "./extensions";
import { WorkspaceSettings } from "./screens/settings/workspace";
import { MailboxSettings } from "./screens/settings/mailboxes";
import { TeamSettings } from "./screens/settings/team";
import { TagSettings } from "./screens/settings/tags";
import { SavedReplySettings } from "./screens/settings/saved-replies";
import { AiTeammateSettings } from "./screens/settings/ai-teammate";
import { ApiAndMcpSettings } from "./screens/settings/api-and-mcp";
import { InboxSubnav } from "./screens/inbox/inbox-subnav";
import { AppearanceSettings } from "./screens/settings/appearance";
import { BrandingSettings } from "./screens/settings/branding";
import { KeyboardShortcutSettings } from "./screens/settings/keyboard-shortcuts";

/** The open-source app's own navigation and settings sections. */

registerNavItem({ id: "inbox", labelKey: "common:nav.inbox", path: "/inbox", icon: Inbox, order: 10, subnav: InboxSubnav, shortcutId: "nav.inbox" });
registerNavItem({ id: "customers", labelKey: "common:nav.customers", path: "/customers", icon: Users, order: 20, shortcutId: "nav.customers" });
registerNavItem({ id: "kb", labelKey: "common:nav.knowledgeBase", path: "/kb", icon: BookOpen, order: 30, shortcutId: "nav.kb" });
registerNavItem({ id: "settings", labelKey: "common:nav.settings", path: "/settings", icon: Settings, order: 90, shortcutId: "nav.settings" });

registerSettingsSection({
  id: "workspace",
  labelKey: "settings:nav.workspace",
  path: "workspace",
  group: "workspace",
  element: <WorkspaceSettings />,
  order: 10,
});
registerSettingsSection({
  id: "mailboxes",
  labelKey: "settings:nav.mailboxes",
  path: "mailboxes",
  group: "workspace",
  element: <MailboxSettings />,
  order: 20,
});
registerSettingsSection({ id: "team", labelKey: "settings:nav.team", path: "team", group: "workspace", element: <TeamSettings />, order: 30 });
registerSettingsSection({ id: "tags", labelKey: "settings:nav.tags", path: "tags", group: "workspace", element: <TagSettings />, order: 40 });
registerSettingsSection({
  id: "saved-replies",
  labelKey: "settings:nav.savedReplies",
  path: "saved-replies",
  group: "workspace",
  element: <SavedReplySettings />,
  order: 50,
});
registerSettingsSection({ id: "ai", labelKey: "settings:nav.aiTeammate", path: "ai", group: "workspace", element: <AiTeammateSettings />, order: 60 });
registerSettingsSection({ id: "api", labelKey: "settings:nav.apiAndMcp", path: "api", group: "workspace", element: <ApiAndMcpSettings />, order: 70 });
registerSettingsSection({ id: "appearance", labelKey: "appearance:nav", path: "appearance", group: "personal", element: <AppearanceSettings />, order: 10 });
registerSettingsSection({ id: "branding", labelKey: "settings:nav.branding", path: "branding", group: "workspace", element: <BrandingSettings />, order: 15 });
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
coreShortcut("nav.inbox", "navigation", "shift+i", 110, "/inbox");
coreShortcut("nav.customers", "navigation", "shift+c", 120, "/customers");
coreShortcut("nav.kb", "navigation", "shift+k", 130, "/kb");
coreShortcut("nav.settings", "navigation", "shift+g", 190, "/settings");
coreShortcut("create.article", "create", "shift+n", 210, "/kb/articles/new");
coreShortcut("ticket.focusReply", "ticket", "/", 310);
coreShortcut("ticket.send", "ticket", "mod+enter", 320);
coreShortcut("ticket.close", "ticket", "shift+x", 330);
coreShortcut("ticket.assignToMe", "ticket", "shift+m", 340);
coreShortcut("ticket.next", "ticket", "alt+arrowdown", 350);
coreShortcut("ticket.previous", "ticket", "alt+arrowup", 360);
