import { z } from "zod";
import { SATISFACTION_DELAY_HOURS } from "../../../shared/satisfaction";
import { getAiSettings, saveAiSettings } from "../../domain/ai-settings";
import { getAutoClose, saveAutoClose } from "../../domain/auto-close";
import { getBusinessHours, saveBusinessHours } from "../../domain/business-hours";
import { getHelpCentreSettings, helpCentreAddress, saveHelpCentreSettings } from "../../domain/help-centre-settings";
import { getSatisfactionSettings, saveSatisfactionSettings } from "../../domain/satisfaction";
import { getSetupChecklist } from "../../domain/setup-checklist";
import { readWidgetSettings, saveWidgetSettings, withScriptUrl } from "../../domain/widget-settings";
import { updateWorkspace } from "../../domain/workspace";
import { appOrigin } from "../../lib/app-url";
import { RequestError } from "../../lib/errors";
import {
  aiSettingsSchema,
  autoCloseSchema,
  businessHoursSchema,
  helpCentreSettingsSchema,
  satisfactionSchema,
  widgetSettingsSchema,
  workspacePatchSchema,
} from "../../lib/schemas";
import { defineTool, type McpTool } from "./tool";

/**
 * The workspace's settings: one tool reads them all, and one per settings screen changes
 * them. A change names only the fields to change; the rest keep their saved values, so an
 * agent never has to send a whole screen back. Provider keys and store passwords are
 * secrets, so they are only entered in the dashboard.
 */

/** Refuses a call that names nothing to change. */
function requireChanges(changes: object): void {
  if (Object.keys(changes).length === 0) {
    throw new RequestError(400, "Say what to change: give at least one setting.");
  }
}

const getWorkspaceSettings = defineTool({
  name: "get_workspace_settings",
  title: "Read the workspace's settings",
  description:
    "Every setting the update_ tools change, as saved now: workspace (name, language, timezone, brand color, logo), businessHours (with the out-of-hours reply), " +
    "autoClose, satisfaction, helpCentre (with its public address), widget (with its embed key and script address) and ai (never the key itself). " +
    "setup lists the first-run steps already done. Read this before changing a setting.",
  input: z.object({}),
  readOnly: true,
  destructive: false,
  openWorld: false,
  permission: null,
  run: async ({ env, db, member, now }) => {
    const { workspace } = member;
    const widget = await readWidgetSettings(db, workspace.id, now);
    const checklist = await getSetupChecklist(db, member);
    return {
      workspace,
      businessHours: await getBusinessHours(db, workspace),
      autoClose: await getAutoClose(db, workspace.id),
      satisfaction: await getSatisfactionSettings(db, workspace.id),
      helpCentre: await getHelpCentreSettings(db, workspace, await helpCentreAddress(env, db, workspace.id)),
      widget: withScriptUrl(widget, appOrigin(env)),
      ai: await getAiSettings(env, db, workspace.id),
      setup: { completedSteps: checklist.completedSteps },
    };
  },
});

const updateWorkspaceDetails = defineTool({
  name: "update_workspace",
  title: "Change the workspace's details",
  description:
    "Changes the workspace's name, default language (like en), timezone (like Europe/London), brand color (like #1d4ed8) or logo address. " +
    "Leave out what shouldn't change. Customers see the name, color and logo in emails, the widget and the help centre.",
  input: workspacePatchSchema,
  readOnly: false,
  destructive: true,
  openWorld: true,
  permission: "manageSettings",
  run: ({ db, member }, input) => {
    requireChanges(input);
    return updateWorkspace(db, member, input);
  },
});

const updateBusinessHours = defineTool({
  name: "update_business_hours",
  title: "Change business hours",
  description:
    'Changes when the team answers. Leave out what shouldn\'t change. days takes only the weekdays to change, each a list of { "start": "09:00", "end": "17:00" } ranges; ' +
    'an empty list closes the day. holidays replaces the whole list of { "date": "YYYY-MM-DD", "name" }. ' +
    "awayReply is sent to customers who write in while the team is closed, so turn it on only when asked to. " +
    "Its answersEmail says whether people who write in by email get it too, or only people using the widget. Changing awayReply takes all of its fields.",
  input: businessHoursSchema.partial().extend({ days: businessHoursSchema.shape.days.partial().optional() }),
  readOnly: false,
  destructive: true,
  openWorld: true,
  permission: "manageSettings",
  run: async ({ db, member, now }, input) => {
    requireChanges(input);
    const current = await getBusinessHours(db, member.workspace);
    const hours = { ...current, ...input, days: { ...current.days, ...input.days } };
    return saveBusinessHours(db, member.workspace, hours, now);
  },
});

const updateAutoClose = defineTool({
  name: "update_auto_close",
  title: "Change auto-close",
  description:
    "Turns auto-close on or off, or changes its days (1 to 365): how long a pending conversation waits without a message before it closes by itself. " +
    "Conversations already past the limit close within the hour, and closing may email the customer a satisfaction survey.",
  input: autoCloseSchema.partial(),
  readOnly: false,
  destructive: true,
  openWorld: true,
  permission: "manageSettings",
  run: async ({ db, member, now }, input) => {
    requireChanges(input);
    const current = await getAutoClose(db, member.workspace.id);
    return saveAutoClose(db, member.workspace.id, { ...current, ...input }, now);
  },
});

const updateSatisfactionSettings = defineTool({
  name: "update_satisfaction_settings",
  title: "Change the satisfaction survey",
  description:
    "Changes the survey customers get after a conversation closes: on or off, its question, whether it asks for a comment, " +
    `and how many hours after closing it goes out (${SATISFACTION_DELAY_HOURS.join(", ")}). Leave out what shouldn't change.`,
  input: satisfactionSchema.partial(),
  readOnly: false,
  destructive: true,
  openWorld: true,
  permission: "manageSettings",
  run: async ({ db, member, now }, input) => {
    requireChanges(input);
    const current = await getSatisfactionSettings(db, member.workspace.id);
    return saveSatisfactionSettings(db, member.workspace.id, { ...current, ...input }, now);
  },
});

const updateHelpCentreSettings = defineTool({
  name: "update_help_centre_settings",
  title: "Change the help centre",
  description:
    "Changes the public help centre: on or off, its title, the intro line under the search box, whether it shows Contact us, and which categories are public. " +
    "Leave out what shouldn't change. publicCategoryIds replaces the whole list, so include the categories that are already public. " +
    "A public category shows its published articles to anyone; drafts stay private.",
  input: helpCentreSettingsSchema.partial(),
  readOnly: false,
  destructive: true,
  openWorld: true,
  permission: "manageSettings",
  run: async ({ env, db, member, now }, input) => {
    requireChanges(input);
    const address = await helpCentreAddress(env, db, member.workspace.id);
    const current = await getHelpCentreSettings(db, member.workspace, address);
    return saveHelpCentreSettings(db, member.workspace, { ...current, ...input }, address, now);
  },
});

const updateWidgetSettings = defineTool({
  name: "update_widget_settings",
  title: "Change the website widget",
  description:
    "Changes the website widget: on or off, the websites allowed to show it (allowedDomains, which replaces the whole list), its layout (tabs or simple), its side, launcher label and welcome message, " +
    "article suggestions, AI answers, the contact form's fields and files, spam protection, and live chat. Leave out what shouldn't change. " +
    "It takes effect on the live website straight away.",
  input: widgetSettingsSchema.partial(),
  readOnly: false,
  destructive: true,
  openWorld: true,
  permission: "manageSettings",
  run: async ({ env, db, member, now }, input) => {
    requireChanges(input);
    const current = await readWidgetSettings(db, member.workspace.id, now);
    const saved = await saveWidgetSettings(db, member.workspace.id, { ...current, ...input }, now);
    return withScriptUrl(saved, appOrigin(env));
  },
});

const updateAiSettings = defineTool({
  name: "update_ai_settings",
  title: "Change the AI teammate",
  description:
    "Changes the AI teammate: on or off, its model, whether it uses the knowledge base, its handoff message, its daily call limit, and its mode. " +
    "Mode draft_only writes drafts for a person to send; resolve_simple sends replies to customers by itself, so choose it only when asked to. " +
    "Leave out what shouldn't change. The provider and its API key are set in the dashboard, in Settings → AI teammate.",
  input: aiSettingsSchema.omit({ provider: true, apiKey: true, removeApiKey: true }).partial(),
  readOnly: false,
  destructive: true,
  openWorld: true,
  permission: "manageSettings",
  run: async ({ env, db, member, now }, input) => {
    requireChanges(input);
    const current = await getAiSettings(env, db, member.workspace.id);
    return saveAiSettings(env, db, member.workspace.id, { ...current, ...input, removeApiKey: false }, now);
  },
});

export const settingsTools: McpTool[] = [
  getWorkspaceSettings,
  updateWorkspaceDetails,
  updateBusinessHours,
  updateAutoClose,
  updateSatisfactionSettings,
  updateHelpCentreSettings,
  updateWidgetSettings,
  updateAiSettings,
];
