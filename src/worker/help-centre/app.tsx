import { Hono, type Context } from "hono";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import type { Child } from "hono/jsx";
import { HELP_CENTRE_ROUTE, helpCentrePaths, PREVIEW_PARAM } from "../../shared/help-centre";
import type { Workspace } from "../../shared/types";
import type { ContactFormValues } from "../../shared/widget";
import { readSessionToken } from "../auth/session-cookie";
import { findSignedInMember } from "../auth/sessions";
import { openDb, type Db } from "../db/client";
import { receiveContactForm } from "../domain/contact-form";
import { helpCentreAddress } from "../domain/help-centre-settings";
import { getHelpCentreHosting } from "../extensions";
import {
  countArticleView,
  findArticlePage,
  findCollectionPage,
  loadPublicHelpCentre,
  presentSite,
  recordHelpfulVote,
  searchArticles,
  type PublicHelpCentre,
} from "../domain/help-centre-site";
import { readWidgetSettings } from "../domain/widget-settings";
import { RequestError } from "../lib/errors";
import { formsTurnstileKey, verifyTurnstile } from "../lib/turnstile";
import { ArticlePage } from "./article-page";
import { CollectionPage } from "./collection-page";
import { checkContactForm, ContactPage, ContactSentPage, HONEYPOT_FIELD, TURNSTILE_FIELD } from "./contact-page";
import { HomePage } from "./home-page";
import { helpCentreTranslator } from "./i18n";
import { pageLink, type PageContext } from "./page-context";
import { SearchPage } from "./search-page";
import { MessagePage, NotFoundPage, TurnedOffPage } from "./status-pages";
import { readHelpfulAnswer, rememberHelpfulAnswer, type HelpfulAnswer } from "./votes-cookie";

/**
 * The public help centre, server-rendered: plain HTML pages that work without
 * JavaScript, so search engines read every page. The open app serves it at
 * /help on the install's own address. Only the image viewer is a script, besides
 * Cloudflare Turnstile's on Contact us while the widget's spam protection is on.
 */

interface HelpCentreEnv {
  Bindings: Env;
  Variables: {
    db: Db;
    help: PublicHelpCentre;
    page: PageContext;
  };
}

type HelpCentreContext = Context<HelpCentreEnv>;

type PageStatus = 200 | 403 | 404 | 409 | 422 | 500;

/** A rendered page, as a standards-mode HTML document. */
function sendPage(context: Context, page: Child, status: PageStatus = 200) {
  return context.html(`<!doctype html>${page}`, status);
}

export const helpCentreApp = new Hono<HelpCentreEnv>().basePath(HELP_CENTRE_ROUTE);

// The vote and the contact form are plain form posts: refuse them from other sites.
helpCentreApp.use(csrf());

/** Previewing while it's off needs a signed-in agent of this workspace; for anyone else, it's just off. */
async function canPreview(context: HelpCentreContext, db: Db, workspace: Workspace): Promise<boolean> {
  if (context.req.query(PREVIEW_PARAM) === undefined) {
    return false;
  }
  const token = readSessionToken(context);
  if (!token) {
    return false;
  }
  const member = await findSignedInMember(db, token, new Date());
  return member !== null && member.workspace.id === workspace.id;
}

/** Every page: find the help centre, then show it, its preview, or the page saying it's off. */
helpCentreApp.use(async (context, next) => {
  const db = openDb(context.env.DB);
  const workspace = await getHelpCentreHosting().workspaceFor(db, new URL(context.req.url).hostname);
  if (!workspace) {
    const t = helpCentreTranslator("en");
    return sendPage(context, <MessagePage t={t} title={t("missing.title")} body={t("missing.body")} retry={false} />, 404);
  }
  const help = await loadPublicHelpCentre(db, workspace);
  const t = helpCentreTranslator(workspace.defaultLanguage);
  const site = presentSite(help, await helpCentreAddress(db, workspace.id, context.req.url));
  const preview = !site.enabled && (await canPreview(context, db, workspace));
  const page: PageContext = { site, t, language: workspace.defaultLanguage, preview };
  if (!site.enabled && !preview) {
    return sendPage(context, <TurnedOffPage page={page} />);
  }
  context.set("db", db);
  context.set("help", help);
  context.set("page", page);
  await next();
});

function notFoundPage(context: HelpCentreContext) {
  return sendPage(context, <NotFoundPage page={context.var.page} />, 404);
}

helpCentreApp.get("/", (context) => {
  return sendPage(context, <HomePage page={context.var.page} />);
});

helpCentreApp.get("/collections/:slug", (context) => {
  const content = findCollectionPage(context.var.help, context.req.param("slug"));
  if (!content) {
    return notFoundPage(context);
  }
  return sendPage(context, <CollectionPage page={context.var.page} content={content} />);
});

helpCentreApp.get("/articles/:slug", async (context) => {
  const { db, help, page } = context.var;
  const article = findArticlePage(help, context.req.param("slug"));
  if (!article) {
    return notFoundPage(context);
  }
  // An agent's preview isn't a reader's visit.
  if (!page.preview) {
    await countArticleView(db, help.workspace.id, article.id);
  }
  return sendPage(context, <ArticlePage page={page} article={article} answer={readHelpfulAnswer(context, article.id)} />);
});

function answerFrom(value: unknown): HelpfulAnswer | null {
  if (value === "yes" || value === "no") {
    return value;
  }
  return null;
}

/** "Was this helpful?": counted once per browser (votes-cookie.ts), then back to the article, which now says thanks. */
helpCentreApp.post("/articles/:slug/vote", async (context) => {
  const { db, help, page } = context.var;
  const article = findArticlePage(help, context.req.param("slug"));
  const form = await context.req.parseBody();
  const answer = answerFrom(form.helpful);
  if (!article || !answer) {
    return notFoundPage(context);
  }
  const firstAnswer = rememberHelpfulAnswer(context, article.id, answer);
  if (firstAnswer && !page.preview) {
    await recordHelpfulVote(db, help.workspace.id, article.id, answer === "yes");
  }
  return context.redirect(`${pageLink(page, helpCentrePaths.article(article.slug))}#vote`, 303);
});

helpCentreApp.get("/search", (context) => {
  const query = (context.req.query("q") ?? "").trim();
  const results = searchArticles(context.var.help, query);
  return sendPage(context, <SearchPage page={context.var.page} query={query} results={results} />);
});

// ---------- Contact us ----------

const emptyContactForm: ContactFormValues = { name: "", email: "", subject: "", message: "" };

function textField(value: unknown): string {
  if (typeof value === "string") {
    return value.trim();
  }
  return "";
}

/** Turnstile's token from the form; null when the form had no check or it never finished. */
function turnstileTokenOf(value: unknown): string | null {
  const token = textField(value);
  if (token === "") {
    return null;
  }
  return token;
}

helpCentreApp.get("/contact", async (context) => {
  const { db, help, page } = context.var;
  if (!page.site.contactUs) {
    return notFoundPage(context);
  }
  const settings = await readWidgetSettings(db, help.workspace.id, new Date());
  const values = { ...emptyContactForm, message: context.req.query("message") ?? "" };
  const turnstileSiteKey = formsTurnstileKey(context.env, settings);
  return sendPage(context, <ContactPage page={page} settings={settings} values={values} errors={{}} formError={null} turnstileSiteKey={turnstileSiteKey} />);
});

helpCentreApp.post("/contact", async (context) => {
  const { db, help, page } = context.var;
  if (!page.site.contactUs) {
    return notFoundPage(context);
  }
  const form = await context.req.parseBody();
  const values: ContactFormValues = {
    name: textField(form.name),
    email: textField(form.email),
    subject: textField(form.subject),
    message: textField(form.message),
  };
  // A bot filled in the hidden field: it sees the usual answer, and nothing is created.
  if (textField(form[HONEYPOT_FIELD]) !== "") {
    return sendPage(context, <ContactSentPage page={page} email={values.email} />);
  }
  const settings = await readWidgetSettings(db, help.workspace.id, new Date());
  const turnstileSiteKey = formsTurnstileKey(context.env, settings);
  const errors = checkContactForm(values, settings, page.t);
  if (Object.keys(errors).length > 0) {
    const withErrors = <ContactPage page={page} settings={settings} values={values} errors={errors} formError={null} turnstileSiteKey={turnstileSiteKey} />;
    return sendPage(context, withErrors, 422);
  }
  // Checked after the fields, so a form with a mistake in it doesn't spend the token.
  if (turnstileSiteKey !== null) {
    const human = await verifyTurnstile(context.env, turnstileTokenOf(form[TURNSTILE_FIELD]), context.req.header("CF-Connecting-IP"));
    if (!human) {
      const formError = page.t("widget:check.failed");
      const refused = <ContactPage page={page} settings={settings} values={values} errors={{}} formError={formError} turnstileSiteKey={turnstileSiteKey} />;
      return sendPage(context, refused, 403);
    }
  }
  try {
    await receiveContactForm(context.env, db, help.workspace.id, values, new Date());
  } catch (error) {
    if (error instanceof RequestError && error.status === 409) {
      const formError = page.t("contact.notSetUp", { name: page.site.workspaceName });
      const notSetUp = <ContactPage page={page} settings={settings} values={values} errors={{}} formError={formError} turnstileSiteKey={turnstileSiteKey} />;
      return sendPage(context, notSetUp, 409);
    }
    throw error;
  }
  return sendPage(context, <ContactSentPage page={page} email={values.email} />);
});

helpCentreApp.all("*", (context) => notFoundPage(context));

helpCentreApp.onError((error, context) => {
  // A form posted from another site: Hono's csrf check refused it.
  if (error instanceof HTTPException) {
    return error.getResponse();
  }
  console.error("Help centre page failed", error);
  const t = helpCentreTranslator("en");
  return sendPage(context, <MessagePage t={t} title={t("error.title")} body={t("error.body")} retry />, 500);
});
