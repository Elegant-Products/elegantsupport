import { createElement, Fragment, type ComponentType, type ReactNode } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import type { Agent, NotificationKind, Permission, Role, TrashKind, TrashRecords, Workspace } from "../shared/types";

/**
 * Extension points. The open-source app registers its own screens here, and
 * extensions add theirs without touching app code. An extension imports these
 * from the package's "elegantsupport/web" entry (src/web/index.ts).
 *
 * Labels are i18n keys ("namespace:key") so they follow the user's language.
 * An extension adds its own namespaces with addLocaleFiles (src/web/i18n).
 */

export interface NavItem {
  id: string;
  labelKey: string;
  path: string;
  icon: ComponentType<{ className?: string }>;
  /** Lower comes first. Core items use 10, 20, 30…; extensions fit between. */
  order: number;
  /** Extra links shown under the item while its page is open, e.g. the inbox views. */
  subnav?: ComponentType;
  /** The keyboard shortcut that opens this page, so the Shift overlay can show it on the item. */
  shortcutId?: string;
  /** Shown only to agents whose role has this permission. Leave it out for a page everyone can use. */
  permission?: Permission;
}

/** A heading in the Settings list. The open app has "workspace" and "personal"; extensions add their own. */
export interface SettingsGroup {
  id: string;
  labelKey: string;
  /** Lower comes first. Core groups use 10 and 20; extensions fit after. */
  order: number;
}

export interface SettingsSection {
  id: string;
  labelKey: string;
  /** Relative to /settings, e.g. "tags" → /settings/tags. */
  path: string;
  /** The id of the SettingsGroup it's listed under. "personal" holds settings that belong to one agent, like Appearance. */
  group: string;
  element: ReactNode;
  order: number;
  /**
   * Listed and opened only by agents whose role has this permission, the one the
   * Worker asks for to save it. Leave it out for a section everyone can use.
   */
  permission?: Permission;
}

export interface ExtraRoute {
  path: string;
  element: ReactNode;
  /** Pages outside the app frame, like sign-up, set this to false. */
  insideShell: boolean;
}

/**
 * Where new accounts sign up. The open app has no sign-up page (its owner invites
 * everyone), so the sign-in page links here only when an extension registers a
 * route at this path.
 */
export const SIGN_UP_PATH = "/sign-up";

/**
 * A host's Create workspace page. Signing in with no workspace left (the cloud allows it)
 * opens it; a host that registers this path registers the page.
 */
export const NEW_WORKSPACE_PATH = "/workspaces/new";

/** The WordPress plugin's Connect FluentCart button. It works for someone with no workspace left too, so sign-in sends them there. */
export const CONNECT_STORE_PATH = "/connect-store";

/**
 * An action a keyboard shortcut can run. The combo is a lowercase string,
 * modifiers first in the order mod, alt, shift, then the key: "mod+k",
 * "shift+i", "alt+arrowdown". `mod` is Cmd on a Mac and Ctrl elsewhere.
 * Agents can rebind every action in Settings → Keyboard shortcuts.
 */
export interface ShortcutAction {
  /** Stable; agents' custom bindings are saved against it. */
  id: string;
  labelKey: string;
  descriptionKey: string;
  /** Actions are grouped under this heading in the settings and the shortcuts list. */
  categoryKey: string;
  defaultCombo: string;
  /** Lower comes first. Core actions use 10, 20, 30…; extensions fit between. */
  order: number;
  /** A page to open. Actions without one run whatever handler a screen registers with useShortcut. */
  path?: string;
}

/** What choosing a quick action in the command palette does. */
export type CommandTarget = { kind: "navigate"; path: string } | { kind: "shortcut"; actionId: string };

/** What the app looks like right now, for a command whose title follows it. */
export interface CommandContext {
  sidebarCollapsed: boolean;
}

/** A quick action in the command palette: a page to open or something to do. */
export interface Command {
  id: string;
  /** A fixed title, or for a toggle, a function that picks the title from the app's state ("Collapse sidebar" or "Expand sidebar"). */
  titleKey: string | ((context: CommandContext) => string);
  /** An i18n key whose text holds extra words the action should match, e.g. "theme light night". */
  keywordsKey?: string;
  icon: ComponentType<{ className?: string }>;
  target: CommandTarget;
  /** The shortcut shown on the right of the row. */
  shortcutId?: string;
  order: number;
}

/**
 * How one kind of notification shows: its icon in the notifications panel,
 * and its row in Settings → You → Notifications, where agents pick how it
 * reaches them. A new kind registers here and gets its row by itself.
 */
export interface NotificationKindDisplay {
  kind: NotificationKind;
  icon: ComponentType<{ className?: string }>;
  /** The row's name, like "New chats". */
  labelKey: string;
  /** One line under the name saying when it's sent. */
  descriptionKey: string;
  /** Lower comes first in Settings. Core kinds use 10, 20, 30…; extensions fit between. */
  order: number;
}

/**
 * How one permission shows on People → Staff → Roles and in a role editor. The open
 * app registers its own in core.tsx. An extension that adds a permission adds it to
 * RolePermissions (src/shared/types.ts), registers it here, and registers it on the
 * server too (worker/auth/permissions.ts).
 */
export interface PermissionDisplay {
  permission: Permission;
  /** Its name, like "Manage team and roles". */
  labelKey: string;
  /** One line saying what it allows. */
  descriptionKey: string;
  /** Lower comes first. Core permissions use 10, 20, 30…; extensions fit between. */
  order: number;
}

/** One column of a Trash tab's table. The page adds "Trashed on" and "Deleted in" after a kind's own columns. */
export interface TrashColumn<Kind extends TrashKind> {
  labelKey: string;
  render(record: TrashRecords[Kind]): ReactNode;
}

/**
 * How the Trash page shows one kind of record: its tab, its table, and where
 * a restored record opens. The open app registers its kinds in core.tsx; an
 * extension that adds a kind of record adds it to TrashRecords (src/shared/types.ts)
 * and registers it here. A kind nobody registers gets no tab.
 */
export interface TrashKindDisplay<Kind extends TrashKind = TrashKind> {
  kind: Kind;
  labelKey: string;
  /** The tab's address: /trash/<path>. */
  path: string;
  /** The permission the Worker asks for to list, move, restore or delete this kind; the tab and its Trash buttons show only with it. */
  permission: Permission;
  icon: ComponentType<{ className?: string }>;
  /** The tab's empty state, e.g. "No conversations in Trash". */
  emptyTitleKey: string;
  /** The first column names the record; it takes the leftover width and truncates a long name. */
  columns: Array<TrashColumn<Kind>>;
  /** Names the record in the Delete forever confirmation and the toasts. */
  nameOf(record: TrashRecords[Kind]): string;
  /** Where the record lives once it is restored, for the toast's Open action. */
  openPath(record: TrashRecords[Kind]): string;
  /** Set when that page also shows the record while it is in Trash, so its row in Trash links there. */
  opensInTrash?: boolean;
  /** For a kind without a page of its own: what a dialog shows, to read, when its row in Trash is pressed. */
  trashDetails?: TrashDetails<Kind>;
  /** Replaces the usual "… restored" toast when restoring doesn't bring everything back, like an agent's conversations. Gets {{name}}. */
  restoredToastKey?: string;
  /**
   * Replaces the usual Delete forever warning when deleting the record takes more
   * with it, like a customer's conversations. Null keeps the usual one.
   */
  deleteForeverWarning?(record: TrashRecords[Kind]): DeleteForeverWarning | null;
  /** Lower comes first. Core kinds use 10, 20, 30…; extensions fit between. */
  order: number;
}

export interface TrashDetails<Kind extends TrashKind> {
  /** "This saved reply is in Trash", and so on. */
  noticeKey: string;
  render(record: TrashRecords[Kind]): ReactNode;
}

/** An i18n key and the values it needs, like { key: "trash:deleteForever.customerBody", values: { count: 4 } }. */
export interface DeleteForeverWarning {
  key: string;
  values: Record<string, string | number>;
}

/**
 * The top of the sidebar. The open app shows its one workspace's name; an
 * extension can replace it, for example with a switcher between workspaces.
 */
/** What a shell gate gets: the signed-in frame with the page in it. */
export interface ShellGateProps {
  children: ReactNode;
}

let shellGate: ComponentType<ShellGateProps> | null = null;

/**
 * Wraps every page inside the signed-in frame, so a host can hold people back from it, like
 * the cloud does until a new workspace's owner has finished setup. It renders its children to
 * let them in. Pages outside the frame (sign-in, /connect-site) never pass through it.
 */
export function setShellGate(component: ComponentType<ShellGateProps>): void {
  shellGate = component;
}

export function getShellGate(): ComponentType<ShellGateProps> | null {
  return shellGate;
}

let sidebarHeader: ComponentType | null = null;

export function setSidebarHeader(component: ComponentType): void {
  sidebarHeader = component;
}

export function getSidebarHeader(): ComponentType | null {
  return sidebarHeader;
}

/**
 * A model the host runs for the AI teammate, offered in Settings → AI teammate as a choice
 * beside the workspace's own key, like the cloud's managed AI. The Worker's side is
 * setAiModelSource with hostProvidesModel (src/worker/extensions.ts). Without one, the
 * workspace's own key is the only way, as in the open app.
 */
export interface HostAiModelDisplay {
  /** i18n keys for the choice's label and its quieter second line. */
  labelKey: string;
  descriptionKey: string;
  /** What fills the keys' {{placeholders}}, like the replies included each month. */
  values: Record<string, string | number>;
}

let hostAiModel: HostAiModelDisplay | null = null;

export function setHostAiModel(display: HostAiModelDisplay): void {
  hostAiModel = display;
}

export function getHostAiModel(): HostAiModelDisplay | null {
  return hostAiModel;
}

const navItems: NavItem[] = [];
const settingsGroups: SettingsGroup[] = [];
const settingsSections: SettingsSection[] = [];
const extraRoutes: ExtraRoute[] = [];
const shortcutActions: ShortcutAction[] = [];
const commands: Command[] = [];
const notificationKinds: NotificationKindDisplay[] = [];
const trashKinds: TrashKindDisplay[] = [];
const permissions: PermissionDisplay[] = [];

export function registerNavItem(item: NavItem): void {
  navItems.push(item);
}

export function registerSettingsGroup(group: SettingsGroup): void {
  settingsGroups.push(group);
}

export function registerSettingsSection(section: SettingsSection): void {
  settingsSections.push(section);
}

export function registerRoute(route: ExtraRoute): void {
  extraRoutes.push(route);
}

export function registerShortcutAction(action: ShortcutAction): void {
  shortcutActions.push(action);
}

export function registerCommand(command: Command): void {
  commands.push(command);
}

export function registerNotificationKind(display: NotificationKindDisplay): void {
  notificationKinds.push(display);
}

export function registerPermission(display: PermissionDisplay): void {
  permissions.push(display);
}

export function registerTrashKind<Kind extends TrashKind>(display: TrashKindDisplay<Kind>): void {
  trashKinds.push(display);
}

export function getNavItems(): NavItem[] {
  return [...navItems].sort((a, b) => a.order - b.order);
}

export function getSettingsGroups(): SettingsGroup[] {
  return [...settingsGroups].sort((a, b) => a.order - b.order);
}

export function getSettingsSections(): SettingsSection[] {
  return [...settingsSections].sort((a, b) => a.order - b.order);
}

export function getExtraRoutes(): ExtraRoute[] {
  return [...extraRoutes];
}

/** Whether an extension registered a sign-up page. */
export function hasSignUpPage(): boolean {
  return extraRoutes.some((route) => route.path === SIGN_UP_PATH);
}

export function getShortcutActions(): ShortcutAction[] {
  return [...shortcutActions].sort((a, b) => a.order - b.order);
}

export function getCommands(): Command[] {
  return [...commands].sort((a, b) => a.order - b.order);
}

/** How a kind of notification shows, or undefined when nothing registered it. */
export function getNotificationKind(kind: NotificationKind): NotificationKindDisplay | undefined {
  return notificationKinds.find((display) => display.kind === kind);
}

/** Every registered kind, in Settings order. */
export function getNotificationKinds(): NotificationKindDisplay[] {
  return [...notificationKinds].sort((a, b) => a.order - b.order);
}

/** Every registered permission, in the order the Roles page lists them. */
export function getPermissions(): PermissionDisplay[] {
  return [...permissions].sort((a, b) => a.order - b.order);
}

export function getTrashKinds(): TrashKindDisplay[] {
  return [...trashKinds].sort((a, b) => a.order - b.order);
}

/** How a kind of Trash shows, or undefined when this edition doesn't have that kind. */
export function getTrashKind(kind: TrashKind): TrashKindDisplay | undefined {
  return trashKinds.find((display) => display.kind === kind);
}

// ---------- Setup checklist ----------

/**
 * One step of the first-run setup checklist (the card on a new workspace
 * and the ring at the top of the sidebar). The open app registers its six
 * steps in core.tsx; extensions add their own between or after them.
 */
export interface SetupStep {
  /** Stable, e.g. "connectEmail". */
  id: string;
  titleKey: string;
  /** One line under the title: what to do and why it helps. */
  descriptionKey: string;
  /** The screen where the agent does the step. */
  path: string;
  icon: ComponentType<{ className?: string }>;
  /** Lower comes first. Core steps use 10, 20, 30…; extensions fit between. */
  order: number;
  /**
   * A hook that says whether the workspace has done the step, from the data
   * that shows it, so the step ticks itself. The checklist calls every
   * registered step's hook on each render, in order.
   */
  useDone: () => UseQueryResult<boolean>;
  /** A how-to video the step row offers in a dialog. */
  video?: SetupStepVideo;
}

/** A YouTube video and the setup.json key of its title. */
export interface SetupStepVideo {
  youtubeId: string;
  titleKey: string;
}

const setupSteps: SetupStep[] = [];

export function registerSetupStep(step: SetupStep): void {
  setupSteps.push(step);
}

export function getSetupSteps(): SetupStep[] {
  return [...setupSteps].sort((a, b) => a.order - b.order);
}

// ---------- Slots ----------

/**
 * A named place on a page where extensions add their own controls. Each name
 * maps to the props its components receive; add a name here when a page
 * gains a slot.
 * - "people.roles.actions": beside the title of People → Staff → Roles,
 *   for an extension that creates roles of its own.
 * - "people.customRole.actions": on the card of each role that isn't built in,
 *   with the role and the people who have it, for editing or trashing it.
 * - "settings.helpCentre.address": under the help centre's address in
 *   Settings → Help centre, for an extension that changes the address.
 * - "shell.notice": a bar under the top bar, on every page in the frame.
 */
export interface SlotProps {
  "people.roles.actions": object;
  "people.customRole.actions": { role: Role; members: Agent[] };
  "settings.helpCentre.address": object;
  "shell.notice": object;
  /** Below Settings → General's form: the cloud's Delete workspace. */
  "settings.workspace.end": { workspace: Workspace };
  /** On /connect-store, when the person can't open the website's workspace: how to reach the host's support. */
  "connectStore.noAccess": object;
}

export type SlotName = keyof SlotProps;

type SlotComponents = { [Name in SlotName]: ComponentType<SlotProps[Name]>[] };

const slots: SlotComponents = {
  "people.roles.actions": [],
  "people.customRole.actions": [],
  "settings.helpCentre.address": [],
  "shell.notice": [],
  "settings.workspace.end": [],
  "connectStore.noAccess": [],
};

export function registerSlot<Name extends SlotName>(name: Name, component: ComponentType<SlotProps[Name]>): void {
  const components: ComponentType<SlotProps[Name]>[] = slots[name];
  components.push(component);
}

type ExtensionSlotProps<Name extends SlotName> = { name: Name } & SlotProps[Name];

/** Renders every component registered for the slot, in the order they registered, with the slot's props. Renders nothing when there are none. */
export function ExtensionSlot<Name extends SlotName>(props: ExtensionSlotProps<Name>): ReactNode {
  const { name, ...componentProps } = props;
  const elements: ReactNode[] = [];
  let index = 0;
  for (const component of slots[name]) {
    elements.push(createElement(component, { ...(componentProps as SlotProps[Name]), key: index }));
    index += 1;
  }
  return createElement(Fragment, null, elements);
}
