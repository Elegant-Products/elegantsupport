import { BookOpen, Inbox, Settings, Users } from "lucide-react";
import { registerNavItem, registerSettingsSection } from "./extensions";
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

/** The open-source app's own navigation and settings sections. */

registerNavItem({ id: "inbox", labelKey: "common:nav.inbox", path: "/inbox", icon: Inbox, order: 10, subnav: InboxSubnav });
registerNavItem({ id: "customers", labelKey: "common:nav.customers", path: "/customers", icon: Users, order: 20 });
registerNavItem({ id: "kb", labelKey: "common:nav.knowledgeBase", path: "/kb", icon: BookOpen, order: 30 });
registerNavItem({ id: "settings", labelKey: "common:nav.settings", path: "/settings", icon: Settings, order: 90 });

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
