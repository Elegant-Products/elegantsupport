import type { ComponentType, ReactNode } from "react";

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

const navItems: NavItem[] = [];
const settingsSections: SettingsSection[] = [];
const extraRoutes: ExtraRoute[] = [];

export function registerNavItem(item: NavItem): void {
  navItems.push(item);
}

export function registerSettingsSection(section: SettingsSection): void {
  settingsSections.push(section);
}

export function registerRoute(route: ExtraRoute): void {
  extraRoutes.push(route);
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
