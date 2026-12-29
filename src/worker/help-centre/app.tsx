import { Hono, type Context } from "hono";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import type { Child } from "hono/jsx";
import { HELP_CENTRE_ROUTE, helpCentrePaths, PREVIEW_PARAM } from "../../shared/help-centre";
import type { Id, StoredWidgetSettings } from "../../shared/types";
import { turnstileFrameUrl, type ContactFormValues } from "../../shared/widget";
import { openDb, type Db } from "../db/client";
import { contactSendAllowed, receiveContactForm } from "../domain/contact-form";
import { previewExpiry } from "../domain/help-centre-preview";
import { getHelpCentreHosting } from "../extensions";
import {
  buildSearchIndex,
  countArticleView,
  findArticlePage,
  findCollectionPage,
  findRenamedArticleSlug,
  findRenamedCollectionSlug,
  loadPublicHelpCentre,
  presentMenu,
  presentSite,
  recordHelpfulVote,
  searchArticles,
  type PublicHelpCentre,
} from "../domain/help-centre-site";
import { readWidgetSettings } from "../domain/widget-settings";
import { appOrigin } from "../lib/app-url";
import { RequestError } from "../lib/errors";
import { formsTurnstileKey, verifyTurnstile } from "../lib/turnstile";
import { ArticlePage } from "./article-page";
import { CollectionPage } from "./collection-page";
import { checkContactForm, ContactPage, ContactSentPage, HONEYPOT_FIELD, TURNSTILE_FIELD } from "./contact-page";
import { HomePage } from "./home-page";
import { helpCentreTranslator } from "./i18n";
import { pageLink, type PageContext } from "./page-context";
import { readPreviewToken, setPreviewCookie } from "./preview-cookie";
import { SearchPage } from "./search-page";
import { buildSitemap } from "./sitemap";
import { MessagePage, NotFoundPage, PreviewExpiredPage, TurnedOffPage } from "./status-pages";
import { readHelpfulAnswer, rememberHelpfulAnswer, type HelpfulAnswer } from "./votes-cookie";

/**
 * The public help centre, server-rendered: plain HTML pages that work without
 * JavaScript, so search engines read every page. The open app serves it at
 * /help on the install's own address; a host can give each help centre an address of its
 * own, and its links follow that address (page-context.ts). Only the live search, the image viewer and the
 * video player are scripts, besides Contact us's spam check while the widget's spam
 * protection is on.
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

type PageStatus = 200 | 403 | 404 | 409 | 410 | 422 | 429 | 500;

/** A rendered page, as a standards-mode HTML document. */
function sendPage(context: Context, page: Child, status: PageStatus = 200) {
  return context.html(`<!doctype html>${page}`, status);
}

export const helpCentreApp = new Hono<HelpCentreEnv>().basePath(HELP_CENTRE_ROUTE);

// The vote and the contact form are plain form posts: refuse them from other sites.
helpCentreApp.use(csrf());

/**
 * The public demo (the var DEMO_NOTHING_SAVED): visitors see every page and every answer, but
 * nothing they do is saved. No article view or vote is counted, and Contact us creates no
 * conversation, so no email or webhook goes out.
 */
function savesNothing(env: Env): boolean {
  const flag: string = env.DEMO_NOTHING_SAVED;
  return flag === "true";
}

/** A preview is for the agent who opened it: never cached on the way, never listed by search engines. */
function keepPrivate(context: HelpCentreContext): void {
  context.header("Cache-Control", "no-store");
  context.header("X-Robots-Tag", "noindex");
}

/** A page's path from its address, without /help. One slash at the start: a path like "//example.com" would lead to another site. */
function pagePathOf(url: URL): string {
  return url.pathname.slice(HELP_CENTRE_ROUTE.length).replace(/^\/+/, "/");
}

/** The page a preview link opened, without the token in its address. */
function addressWithoutToken(requestUrl: string, page: PageContext): string {
  const url = new URL(requestUrl);
  url.searchParams.delete(PREVIEW_PARAM);
  return `${pageLink(page, pagePathOf(url))}${url.search}`;
}

/** A preview link: its token goes into the preview cookie, then the same page again without it. */
async function openPreviewLink(context: HelpCentreContext, db: Db, workspaceId: Id, token: string, page: PageContext) {
  keepPrivate(context);
  const expiresAt = await previewExpiry(db, workspaceId, token, new Date());
  if (!expiresAt) {
    return sendPage(context, <PreviewExpiredPage page={page} />, 410);
  }
  setPreviewCookie(context, token, expiresAt);
  return context.redirect(addressWithoutToken(context.req.url, page), 303);
}

/** This browser opened a preview link of this workspace's that still works. */
async function hasPreviewCookie(context: HelpCentreContext, db: Db, workspaceId: Id): Promise<boolean> {
  const token = readPreviewToken(context);
  if (!token) {
    return false;
  }
  return (await previewExpiry(db, workspaceId, token, new Date())) !== null;
}

/** Every page: find the help centre, then show it, its preview, or the page saying it's off. */
helpCentreApp.use(async (context, next) => {
  const db = openDb(context.env.DB);
  const hosted = await getHelpCentreHosting().helpCentreFor(db, context.req.raw, appOrigin(context.env));
  if (!hosted) {
    const t = helpCentreTranslator("en");
    return sendPage(context, <MessagePage t={t} title={t("missing.title")} body={t("missing.body")} retry={false} />, 404);
  }
  const { workspace, address } = hosted;
  const help = await loadPublicHelpCentre(db, workspace);
  const t = helpCentreTranslator(workspace.defaultLanguage);
  const site = presentSite(help, address);
  const linkToken = context.req.query(PREVIEW_PARAM);
  if (linkToken !== undefined) {
    return openPreviewLink(context, db, workspace.id, linkToken, { site, t, language: workspace.defaultLanguage, preview: false });
  }
  // Previewing only matters while it's off: customers see the same pages once it's on.
  const preview = !site.enabled && (await hasPreviewCookie(context, db, workspace.id));
  const page: PageContext = { site, t, language: workspace.defaultLanguage, preview };
  if (!site.enabled && !preview) {
    return sendPage(context, <TurnedOffPage page={page} />);
  }
  if (preview) {
    keepPrivate(context);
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

helpCentreApp.get("/collections/:slug", async (context) => {
  const slug = context.req.param("slug");
  const content = findCollectionPage(context.var.help, slug);
  if (!content) {
    // A renamed collection's old address moves for good to its new one.
    const currentSlug = await findRenamedCollectionSlug(context.var.db, context.var.help, slug);
    if (currentSlug) {
      return context.redirect(pageLink(context.var.page, helpCentrePaths.collection(currentSlug)), 301);
    }
    return notFoundPage(context);
  }
  return sendPage(context, <CollectionPage page={context.var.page} menu={presentMenu(context.var.help)} content={content} />);
});

helpCentreApp.get("/articles/:slug", async (context) => {
  const { db, help, page } = context.var;
  const slug = context.req.param("slug");
  const article = findArticlePage(help, slug);
  if (!article) {
    // A renamed article's old address moves for good to its new one.
    const currentSlug = await findRenamedArticleSlug(db, help, slug);
    if (currentSlug) {
      return context.redirect(pageLink(page, helpCentrePaths.article(currentSlug)), 301);
    }
    return notFoundPage(context);
  }
  // An agent's preview isn't a reader's visit. The reader doesn't wait for the count.
  if (!page.preview && !savesNothing(context.env)) {
    context.executionCtx.waitUntil(countArticleView(db, help.workspace.id, article.id));
  }
  const answer = readHelpfulAnswer(context, article.id);
  return sendPage(context, <ArticlePage page={page} menu={presentMenu(help)} article={article} answer={answer} />);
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
  if (firstAnswer && !page.preview && !savesNothing(context.env)) {
    await recordHelpfulVote(db, help.workspace.id, article.id, answer === "yes");
  }
  return context.redirect(`${pageLink(page, helpCentrePaths.article(article.slug))}#vote`, 303);
});

helpCentreApp.get("/search", (context) => {
  const query = (context.req.query("q") ?? "").trim();
  const results = searchArticles(context.var.help, query);
  return sendPage(context, <SearchPage page={context.var.page} query={query} results={results} />);
});

/**
 * Every article's text, which the search box loads once and searches in the browser
 * (src/web/help-centre/search.ts). A reader's browser keeps it for five minutes, so going from
 * page to page doesn't load it again; the results page always reads the articles as they are now.
 */
helpCentreApp.get(helpCentrePaths.searchIndex, (context) => {
  const index = buildSearchIndex(context.var.help, (slug) => pageLink(context.var.page, helpCentrePaths.article(slug)));
  context.header("X-Robots-Tag", "noindex");
  if (!context.var.page.preview) {
    context.header("Cache-Control", "private, max-age=300");
  }
  return context.json(index);
});

helpCentreApp.get(helpCentrePaths.sitemap, (context) => {
  const sitemap = buildSitemap(context.var.help, context.var.page.site.url);
  return context.body(sitemap, 200, { "Content-Type": "application/xml; charset=utf-8" });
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

/**
 * Contact us's spam check: the install's Turnstile frame (routes/turnstile-frame.ts) for
 * this page, on whichever address it was opened on. Null while the widget's spam
 * protection is off, or the install has no Turnstile keys: then nothing is checked.
 */
function spamCheckUrlFor(context: HelpCentreContext, settings: StoredWidgetSettings): string | null {
  if (formsTurnstileKey(context.env, settings) === null) {
    return null;
  }
  // The API, where create-worker.ts mounts it, on the install's own address.
  const apiUrl = `${appOrigin(context.env)}/api`;
  const pageOrigin = new URL(context.req.url).origin;
  return turnstileFrameUrl(apiUrl, settings.embedKey, pageOrigin);
}

helpCentreApp.get("/contact", async (context) => {
  const { db, help, page } = context.var;
  if (!page.site.contactUs) {
    return notFoundPage(context);
  }
  const settings = await readWidgetSettings(db, help.workspace.id, new Date());
  const values = { ...emptyContactForm, message: context.req.query("message") ?? "" };
  const spamCheckUrl = spamCheckUrlFor(context, settings);
  return sendPage(context, <ContactPage page={page} settings={settings} values={values} errors={{}} formError={null} spamCheckUrl={spamCheckUrl} />);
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
  const spamCheckUrl = spamCheckUrlFor(context, settings);
  // The widget's contact form shares this limit, per IP address.
  if (!(await contactSendAllowed(context.env, context.req.header("CF-Connecting-IP")))) {
    const formError = page.t("contact.tooMany");
    const limited = <ContactPage page={page} settings={settings} values={values} errors={{}} formError={formError} spamCheckUrl={spamCheckUrl} />;
    return sendPage(context, limited, 429);
  }
  const errors = checkContactForm(values, settings, page.t);
  if (Object.keys(errors).length > 0) {
    const withErrors = <ContactPage page={page} settings={settings} values={values} errors={errors} formError={null} spamCheckUrl={spamCheckUrl} />;
    return sendPage(context, withErrors, 422);
  }
  // Checked after the fields, so a form with a mistake in it doesn't spend the token.
  if (spamCheckUrl !== null) {
    const human = await verifyTurnstile(context.env, turnstileTokenOf(form[TURNSTILE_FIELD]), context.req.header("CF-Connecting-IP"));
    if (!human) {
      const formError = page.t("widget:check.failed");
      const refused = <ContactPage page={page} settings={settings} values={values} errors={{}} formError={formError} spamCheckUrl={spamCheckUrl} />;
      return sendPage(context, refused, 403);
    }
  }
  if (savesNothing(context.env)) {
    return sendPage(context, <ContactSentPage page={page} email={values.email} />);
  }
  try {
    // A form that got here with the spam check showing passed it.
    const turnstilePassed = spamCheckUrl !== null;
    await receiveContactForm(context.env, db, help.workspace.id, values, turnstilePassed, null, new Date());
  } catch (error) {
    if (error instanceof RequestError && error.status === 409) {
      const formError = page.t("contact.notSetUp", { name: page.site.workspaceName });
      const notSetUp = <ContactPage page={page} settings={settings} values={values} errors={{}} formError={formError} spamCheckUrl={spamCheckUrl} />;
      return sendPage(context, notSetUp, 409);
    }
    throw error;
  }
  return sendPage(context, <ContactSentPage page={page} email={values.email} />);
});

/** An address with a slash at the end moves for good to the page without it. */
helpCentreApp.get("*", (context, next) => {
  const url = new URL(context.req.url);
  if (!url.pathname.endsWith("/")) {
    return next();
  }
  const path = pagePathOf(url).replace(/\/+$/, "");
  return Promise.resolve(context.redirect(`${pageLink(context.var.page, path)}${url.search}`, 301));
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
