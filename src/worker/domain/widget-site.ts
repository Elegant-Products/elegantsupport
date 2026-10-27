import { eq } from "drizzle-orm";
import { nextOpening } from "../../shared/business-hours";
import type {
  Id,
  StoredWidgetSettings,
  WidgetArticle,
  WidgetArticleSummary,
  WidgetConfig,
  WidgetContactMessage,
  WidgetCustomerSettings,
  WidgetRatingSettings,
  Workspace,
} from "../../shared/types";
import { contactFormProblems, matchArticles, type ContactFormValues } from "../../shared/widget";
import type { Db } from "../db/client";
import { workspaces } from "../db/schema";
import { helpCentreTranslator, widgetStrings } from "../help-centre/i18n";
import { notFound, RequestError } from "../lib/errors";
import { isoTime } from "../lib/time";
import { formsTurnstileKey } from "../lib/turnstile";
import { readAiSettings } from "./ai-settings";
import { getBusinessHours } from "./business-hours";
import { receiveContactForm } from "./contact-form";
import { countArticleView, loadPublicHelpCentre } from "./help-centre-site";
import { helpCentreAddress, readHelpCentreSettings } from "./help-centre-settings";
import { checkHuman, checkOrigin, findSatisfactionSettings, findWidgetByEmbedKey, type WidgetOwner } from "./widget-access";
import { someoneIsOnline } from "./widget-chat-start";
import { toWorkspace } from "./workspace";

/**
 * What widget.js reads and sends from a customer's website, besides the live chat
 * (widget-chat*.ts): its config, article suggestions, an article, and the contact
 * form. Every call names the widget by its embed key and must come from one of its
 * allowed websites. Articles are the help centre's: published, not in Trash, in a
 * public collection (loadPublicHelpCentre), so the widget never shows a private one.
 */

/** Who is calling: the embed key, the page's Origin header, this install's own origin (always allowed), and the caller's IP address. */
export interface WidgetCaller {
  embedKey: string;
  origin: string | undefined;
  appOrigin: string;
  ip: string | undefined;
}

interface OpenWidget {
  workspace: Workspace;
  settings: StoredWidgetSettings;
}

async function loadWorkspace(db: Db, workspaceId: Id): Promise<Workspace> {
  const row = await db.query.workspaces.findFirst({ where: eq(workspaces.id, workspaceId) });
  if (!row) {
    throw notFound("workspace");
  }
  return toWorkspace(row);
}

/** The widget with this embed key, turned on, called from one of its allowed websites. */
async function findOpenWidget(db: Db, caller: WidgetCaller, now: Date): Promise<OpenWidget> {
  const { workspaceId, settings } = await findWidgetByEmbedKey(db, caller.embedKey, now);
  checkOrigin(caller.origin, caller.appOrigin, settings);
  if (!settings.enabled) {
    throw new RequestError(409, "This widget is turned off. Turn it on under Settings → Website widget.");
  }
  return { workspace: await loadWorkspace(db, workspaceId), settings };
}

// ---------- Config ----------

/**
 * What customers see and how the forms behave. The allowed sites and the embed key stay
 * private. AI answers are offered only while the AI teammate is on too, since the answer
 * endpoint refuses them otherwise; spam protection only while the install has Turnstile's
 * keys, since nothing is checked without them.
 */
function customerSettings(env: Env, settings: StoredWidgetSettings, aiTeammateOn: boolean): WidgetCustomerSettings {
  return {
    position: settings.position,
    launcherLabel: settings.launcherLabel,
    welcomeMessage: settings.welcomeMessage,
    articleSuggestions: settings.articleSuggestions,
    aiAnswers: settings.aiAnswers && aiTeammateOn,
    nameField: settings.nameField,
    subjectField: settings.subjectField,
    attachments: settings.attachments,
    spamProtection: formsTurnstileKey(env, settings) !== null,
    liveChat: settings.liveChat,
    aiFirstResponder: settings.aiFirstResponder,
    chatEmail: settings.chatEmail,
  };
}

/** The question a chat's "Chat ended" screen asks, or null while ratings are off (the chat's rating endpoint refuses them then). */
async function ratingSettings(db: Db, workspaceId: Id): Promise<WidgetRatingSettings | null> {
  const satisfaction = await findSatisfactionSettings(db, workspaceId);
  if (!satisfaction || !satisfaction.enabled) {
    return null;
  }
  return { question: satisfaction.question, askForComment: satisfaction.askForComment };
}

/** When the team opens again while it is outside business hours; null while it is open. */
async function awayUntil(db: Db, workspace: Workspace, now: Date): Promise<string | null> {
  const opensAt = nextOpening(await getBusinessHours(db, workspace), now);
  if (!opensAt) {
    return null;
  }
  return isoTime(opensAt);
}

/** Only meaningful with live chat on: otherwise the widget never offers a chat. */
async function isTeamOnline(db: Db, workspaceId: Id, settings: StoredWidgetSettings): Promise<boolean> {
  if (!settings.liveChat) {
    return false;
  }
  return someoneIsOnline(db, workspaceId);
}

export async function getWidgetConfig(env: Env, db: Db, caller: WidgetCaller, now: Date): Promise<WidgetConfig> {
  const { workspace, settings } = await findOpenWidget(db, caller, now);
  const helpCentre = await readHelpCentreSettings(db, workspace);
  const { language, strings } = widgetStrings(workspace.defaultLanguage);
  const ai = await readAiSettings(db, workspace.id);
  return {
    settings: customerSettings(env, settings, ai.enabled),
    workspaceName: workspace.name,
    brandColor: workspace.brandColor,
    logoUrl: workspace.logoUrl,
    helpCentreName: helpCentre.title,
    language,
    strings,
    rating: await ratingSettings(db, workspace.id),
    teamOnline: await isTeamOnline(db, workspace.id, settings),
    awayUntil: await awayUntil(db, workspace, now),
  };
}

// ---------- Articles ----------

/** Up to 4 public articles that share a word with the question; the 3 most read without one. None while suggestions are off. */
export async function suggestWidgetArticles(db: Db, caller: WidgetCaller, question: string, now: Date): Promise<WidgetArticleSummary[]> {
  const { workspace, settings } = await findOpenWidget(db, caller, now);
  if (!settings.articleSuggestions) {
    return [];
  }
  const help = await loadPublicHelpCentre(db, workspace);
  const suggestions: WidgetArticleSummary[] = [];
  for (const article of matchArticles(help.articles, question)) {
    suggestions.push({ id: article.id, title: article.title });
  }
  return suggestions;
}

/** A public article, opened in the widget. It counts as a view, as on the help centre. */
export async function getWidgetArticle(db: Db, caller: WidgetCaller, articleId: Id, now: Date): Promise<WidgetArticle> {
  const { workspace } = await findOpenWidget(db, caller, now);
  const help = await loadPublicHelpCentre(db, workspace);
  const article = help.articles.find((candidate) => candidate.id === articleId);
  if (!article) {
    throw notFound("article");
  }
  await countArticleView(db, workspace.id, article.id);
  return { id: article.id, title: article.title, body: article.body };
}

// ---------- The spam check ----------

/** What the spam check's frame (routes/turnstile-frame.ts) draws: Turnstile with this site key, on a page in this language. */
export interface TurnstileFrame {
  siteKey: string;
  language: string;
}

/**
 * The help centre's own address, as an origin: where the host serves this workspace's
 * help centre (helpCentreAddress, which a host can move to a custom domain).
 */
async function helpCentreOrigin(env: Env, db: Db, workspaceId: Id): Promise<string> {
  const address = await helpCentreAddress(env, db, workspaceId);
  return new URL(address).origin;
}

/**
 * The page holding the spam check's frame must be the workspace's help centre (its
 * Contact us), one of the widget's allowed websites, or the install's own pages.
 */
async function checkFrameParent(env: Env, db: Db, owner: WidgetOwner, caller: WidgetCaller): Promise<void> {
  const helpCentre = await helpCentreOrigin(env, db, owner.workspaceId);
  if (caller.origin === helpCentre) {
    return;
  }
  checkOrigin(caller.origin, caller.appOrigin, owner.settings);
}

/**
 * The frame that runs Turnstile for widget.js and for the help centre's Contact us (the
 * caller's origin is the page's, from the frame's address). It answers whether or not
 * the widget is turned on, since Contact us follows the widget's spam protection either
 * way. A 404 while spam protection is off, since no form then asks for it.
 */
export async function getTurnstileFrame(env: Env, db: Db, caller: WidgetCaller, now: Date): Promise<TurnstileFrame> {
  const owner = await findWidgetByEmbedKey(db, caller.embedKey, now);
  await checkFrameParent(env, db, owner, caller);
  const siteKey = formsTurnstileKey(env, owner.settings);
  if (siteKey === null) {
    throw new RequestError(404, "Spam protection is off for this widget.");
  }
  const workspace = await loadWorkspace(db, owner.workspaceId);
  return { siteKey, language: widgetStrings(workspace.defaultLanguage).language };
}

// ---------- The contact form ----------

/** What the form asked for, trimmed. A field the settings hide is left empty, whatever was sent. */
function formValues(message: WidgetContactMessage, settings: StoredWidgetSettings): ContactFormValues {
  let name = message.name.trim();
  if (settings.nameField === "hidden") {
    name = "";
  }
  let subject = message.subject.trim();
  if (settings.subjectField === "hidden") {
    subject = "";
  }
  return { name, email: message.email.trim(), subject, message: message.message.trim() };
}

/**
 * The widget's contact form: a new conversation, through the same receiveContactForm
 * as the help centre's Contact us. A message with the hidden honeypot field filled in
 * gets the usual answer and is quietly dropped. With spam protection on, Turnstile's
 * token is checked last, so a form with a mistake in it doesn't spend the token.
 */
export async function sendWidgetContactMessage(env: Env, db: Db, caller: WidgetCaller, message: WidgetContactMessage, now: Date): Promise<void> {
  const { workspace, settings } = await findOpenWidget(db, caller, now);
  if (message.website.trim() !== "") {
    return;
  }
  const values = formValues(message, settings);
  const problems = contactFormProblems(values, settings);
  if (problems.length > 0) {
    const t = helpCentreTranslator(workspace.defaultLanguage);
    throw new RequestError(400, t(`widget:form.errors.${problems[0]}`));
  }
  await checkHuman(env, db, { workspaceId: workspace.id, settings }, { turnstileToken: message.turnstileToken, ip: caller.ip });
  await receiveContactForm(env, db, workspace.id, values, now);
}
