import { createElement, Fragment, type ComponentType, type ReactNode } from "react";
import type { Agent } from "../shared/types";

/**
 * Extension points. The open-source app registers its own screens here, and
 * extensions add theirs without touching app code. The cloud edition's
 * screens (src/web/cloud) register through this file too; when they move to
 * the private elegantsupport-cloud repo, nothing in the open app changes.
 *
 * Labels are i18n keys ("namespace:key") so they follow the user's language.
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
}

export interface SettingsSection {
  id: string;
  labelKey: string;
  /** Relative to /settings, e.g. "billing" → /settings/billing. */
  path: string;
  /** "personal" holds settings that belong to one agent, like Appearance. */
  group: "workspace" | "personal" | "account";
  element: ReactNode;
  order: number;
}

export interface ExtraRoute {
  path: string;
  element: ReactNode;
  /** Pages outside the app frame, like sign-up, set this to false. */
  insideShell: boolean;
}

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

/** A quick action in the command palette: a page to open or something to do. */
export interface Command {
  id: string;
  titleKey: string;
  /** An i18n key whose text holds extra words the action should match, e.g. "theme light night". */
  keywordsKey?: string;
  icon: ComponentType<{ className?: string }>;
  target: CommandTarget;
  /** The shortcut shown on the right of the row. */
  shortcutId?: string;
  order: number;
}

/**
 * The top of the sidebar. The open app shows its one workspace's name; the
 * cloud edition replaces it with a workspace switcher.
 */
let sidebarHeader: ComponentType | null = null;

export function setSidebarHeader(component: ComponentType): void {
  sidebarHeader = component;
}

export function getSidebarHeader(): ComponentType | null {
  return sidebarHeader;
}

const navItems: NavItem[] = [];
const settingsSections: SettingsSection[] = [];
const extraRoutes: ExtraRoute[] = [];
const shortcutActions: ShortcutAction[] = [];
const commands: Command[] = [];

export function registerNavItem(item: NavItem): void {
  navItems.push(item);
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

export function getNavItems(): NavItem[] {
  return [...navItems].sort((a, b) => a.order - b.order);
}

export function getSettingsSections(): SettingsSection[] {
  return [...settingsSections].sort((a, b) => a.order - b.order);
}

export function getExtraRoutes(): ExtraRoute[] {
  return [...extraRoutes];
}

export function getShortcutActions(): ShortcutAction[] {
  return [...shortcutActions].sort((a, b) => a.order - b.order);
}

export function getCommands(): Command[] {
  return [...commands].sort((a, b) => a.order - b.order);
}

// ---------- Slots ----------

/**
 * A named place on a page where extensions add their own sections, below
 * what the open app shows there. Each name is one place; add a name here
 * when a page gains a slot.
 * - "people.roles": People → Staff → Roles, after Owner, Admin and Agent.
 */
export type SlotName = "people.roles";

const slots = new Map<SlotName, ComponentType[]>();

export function registerSlot(name: SlotName, component: ComponentType): void {
  const components = slots.get(name) ?? [];
  slots.set(name, [...components, component]);
}

export function getSlotComponents(name: SlotName): ComponentType[] {
  return slots.get(name) ?? [];
}

/** Renders every component registered for the slot, in the order they registered. Renders nothing when there are none. */
export function ExtensionSlot({ name }: { name: SlotName }): ReactNode {
  const elements: ReactNode[] = [];
  let index = 0;
  for (const component of getSlotComponents(name)) {
    elements.push(createElement(component, { key: index }));
    index += 1;
  }
  return createElement(Fragment, null, elements);
}

// ---------- Overrides ----------

/**
 * Components an extension can swap for its own. Each name maps to the props
 * the component receives; the open app renders getOverride(name, Default), so
 * it never knows what replaced it. Add a name here when a page gains one.
 * - "people.agentRole": the Role dropdown in an agent's row on People → Staff → Agents.
 *   The cloud edition replaces it to offer custom roles as well.
 */
export interface OverrideProps {
  "people.agentRole": { agent: Agent; canChange: boolean };
}

export type OverrideName = keyof OverrideProps;

const overrides: { [Name in OverrideName]?: ComponentType<OverrideProps[Name]> } = {};

export function registerOverride<Name extends OverrideName>(name: Name, component: ComponentType<OverrideProps[Name]>): void {
  overrides[name] = component;
}

/** The component an extension registered for this name, or the open app's own. */
export function getOverride<Name extends OverrideName>(name: Name, fallback: ComponentType<OverrideProps[Name]>): ComponentType<OverrideProps[Name]> {
  const replacement = overrides[name];
  if (replacement) {
    return replacement;
  }
  return fallback;
}
