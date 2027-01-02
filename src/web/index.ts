/**
 * The open app's import surface, imported as "elegantsupport/web". An
 * extension (like a private hosted edition) builds its screens from these:
 * the extension points, the shared components, the API client and its query
 * hooks, and the helpers below. It never reaches into the files themselves,
 * so the open app can move things around behind this list.
 *
 * Start the dashboard with "elegantsupport/web/start"; give an extension's
 * mock data to the open mock through "elegantsupport/web/mock"; the data
 * shapes are in "elegantsupport/shared".
 */

// ---------- Extension points and strings ----------
export * from "./extensions";
export { addLocaleFiles, type LocaleFiles } from "./i18n";

// ---------- API ----------
export * from "./api";
export * from "./api/queries";
export { requestJson } from "./api/http/request";
export { helpCentreKeys } from "./help-centre/queries";

// ---------- Shared components ----------
export * from "./components/attachment";
export * from "./components/attachment-preview";
export * from "./components/badges";
export * from "./components/button";
export * from "./components/callout";
export * from "./components/choice-group";
export * from "./components/code-block";
export * from "./components/copy";
export * from "./components/disclosure-row";
export * from "./components/fields";
export * from "./components/formatted-text";
export * from "./components/image-upload";
export * from "./components/keys";
export * from "./components/layout";
export * from "./components/media-viewer";
export * from "./components/menu";
export * from "./components/modal";
export * from "./components/popover";
export * from "./components/presence";
export * from "./components/progress-ring";
export * from "./components/property-list";
export * from "./components/rating-badge";
export * from "./components/rich-text-editor";
export * from "./components/rich-text-extensions";
export * from "./components/rich-text-toolbar";
export * from "./components/section-layout";
export * from "./components/section-list";
export type { SectionGroup, SectionLink } from "./components/section-context";
export * from "./components/select";
export * from "./components/select-option-row";
export * from "./components/select-value";
export * from "./components/sidebar-card";
export * from "./components/states";
export * from "./components/progress-bar";
export * from "./components/swatch-group";
export * from "./components/table";
export * from "./components/tap-area";
export * from "./components/toast";
export * from "./components/toggles";
export * from "./components/workspace-logo";

// ---------- Helpers ----------
export * from "./lib/agent-avatar";
export * from "./lib/cx";
export * from "./lib/format";
export * from "./lib/timezone";
export { useDebouncedValue } from "./lib/use-debounced-value";
export * from "./lib/validation";

// ---------- Pieces of open screens that extensions reuse ----------
export { AuthCard } from "./screens/auth/auth-card";
export { InviteAgentModal } from "./screens/people/staff/agent-invite-modal";
export { AddMailboxModal } from "./screens/settings/mailbox-add-modal";
export { RefusedWidgetSite } from "./screens/settings/widget-sites";
export { PasswordRules } from "./screens/auth/password-rules";
export { builtInRoleName, roleLabel } from "./screens/people/staff/roles";
export { BrandMark } from "./shell/brand-mark";
export { IconCount } from "./shell/side-counts";
export { WorkspaceTitle } from "./shell/workspace-title";
export { useTrashActions, type TrashTarget } from "./trash/use-trash-actions";
