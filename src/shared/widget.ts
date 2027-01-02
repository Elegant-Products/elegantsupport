import { isValidEmail } from "./email";
import { inCategoryOrder } from "./knowledge-base";
import type { Id, KbCategoryIcon, WidgetArticleSummary, WidgetCollection, WidgetFieldRule } from "./types";

/** Website widget limits and rules the settings screen, the widget and the Worker share. */

export const WIDGET_LAUNCHER_LABEL_MAX_LENGTH = 24;
export const WIDGET_WELCOME_MAX_LENGTH = 120;

/** A website's address, like elegantproducts.ai or docs.elegantproducts.ai: two or more labels of letters, digits and hyphens. */
const WEBSITE_HOSTNAME_PATTERN = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;

/** Whether a site can go on the widget's allowed list. Expects it lower-case, without https:// or a path. */
export function isWebsiteHostname(value: string): boolean {
  return WEBSITE_HOSTNAME_PATTERN.test(value);
}

/** Accepts "https://www.elegantproducts.ai/pricing" and keeps "www.elegantproducts.ai". */
export function hostnameFromTyped(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");
}

/** What a customer pastes into their site: the install's widget.js with this workspace's embed key. */
export function widgetSnippet(widget: { scriptUrl: string; embedKey: string }): string {
  return `<script src="${widget.scriptUrl}" data-workspace="${widget.embedKey}" async></script>`;
}

/** The site itself or its www. address: "elegantproducts.ai" allows https://www.elegantproducts.ai too. Other subdomains are listed on their own. */
export function isAllowedHost(hostname: string, allowedDomains: string[]): boolean {
  for (const domain of allowedDomains) {
    const allowed = domain.toLowerCase();
    if (hostname === allowed || hostname === `www.${allowed}`) {
      return true;
    }
  }
  return false;
}

// ---------- Article suggestions ----------
// The widget's home screen suggests articles as the customer types. The dashboard's
// preview matches the knowledge base it already has; the Worker matches the help
// centre's public articles for the real widget. Both use these rules.

/** Words this short ("a", "is", "my") are left out when matching. */
const MIN_WORD_LENGTH = 3;
const MAX_MATCHES = 4;
const MAX_POPULAR = 3;

interface MatchableArticle {
  title: string;
  body: string;
  views: number;
}

function mostViewedFirst(a: MatchableArticle, b: MatchableArticle): number {
  return b.views - a.views;
}

/** Up to 4 articles whose title or body share a word with the question; the 3 most viewed when there's no question yet. */
export function matchArticles<Article extends MatchableArticle>(articles: Article[], question: string): Article[] {
  const words = question
    .toLowerCase()
    .split(/\W+/)
    .filter((word) => word.length >= MIN_WORD_LENGTH);
  if (words.length === 0) {
    return [...articles].sort(mostViewedFirst).slice(0, MAX_POPULAR);
  }
  const matches: Article[] = [];
  for (const article of articles) {
    const text = `${article.title} ${article.body}`.toLowerCase();
    if (words.some((word) => text.includes(word))) {
      matches.push(article);
    }
  }
  return matches.slice(0, MAX_MATCHES);
}

interface GroupedCategory {
  id: Id;
  name: string;
  icon: KbCategoryIcon;
}

interface GroupedArticle extends MatchableArticle {
  id: Id;
  categoryId: Id;
  position: number;
}

/** The knowledge base as the widget's Help lists it: the categories in the order given, without the empty ones, and each one's articles in its own order. */
export function groupIntoCollections(categories: GroupedCategory[], articles: GroupedArticle[]): WidgetCollection[] {
  const sortedArticles = [...articles].sort(inCategoryOrder);
  const collections: WidgetCollection[] = [];
  for (const category of categories) {
    const inCategory: WidgetArticleSummary[] = [];
    for (const article of sortedArticles) {
      if (article.categoryId === category.id) {
        inCategory.push({ id: article.id, title: article.title });
      }
    }
    if (inCategory.length > 0) {
      collections.push({ id: category.id, name: category.name, icon: category.icon, articles: inCategory });
    }
  }
  return collections;
}

// ---------- The contact form ----------
// The widget's form, the help centre's Contact us page and the widget's public
// endpoint all check a message with these rules.

export type ContactFormField = "name" | "email" | "subject" | "message";

/** A contact form as the customer filled it in. Name and subject are empty when the form doesn't ask. */
export interface ContactFormValues {
  name: string;
  email: string;
  subject: string;
  message: string;
}

/** Whether the form asks for the name and the subject. */
export interface ContactFormRules {
  nameField: WidgetFieldRule;
  subjectField: WidgetFieldRule;
}

/** The fields the message can't be sent without, in the form's order. Empty when it's ready to send. */
export function contactFormProblems(values: ContactFormValues, rules: ContactFormRules): ContactFormField[] {
  const problems: ContactFormField[] = [];
  if (rules.nameField === "required" && values.name.trim() === "") {
    problems.push("name");
  }
  if (!isValidEmail(values.email)) {
    problems.push("email");
  }
  if (rules.subjectField === "required" && values.subject.trim() === "") {
    problems.push("subject");
  }
  if (values.message.trim() === "") {
    problems.push("message");
  }
  return problems;
}

// ---------- Spam protection ----------
// widget.js runs on customers' own sites, and a Turnstile site key only works on the
// hostnames it lists. So the challenge runs in a small frame on the helpdesk's own
// address (routes/turnstile-frame.ts), which posts its token to the widget's page.

/** The frame's address under the API, with ?key=<embed key>&origin=<the page's origin>, and &after=<error code> when a check failed just before. */
export const TURNSTILE_FRAME_PATH = "/widget/turnstile-frame";

/**
 * The frame's full address, for the page at `pageOrigin` (like "https://elegantproducts.ai").
 * `apiUrl` is the install's API as a full address, like "https://help.example.com/api".
 */
export function turnstileFrameUrl(apiUrl: string, embedKey: string, pageOrigin: string): string {
  const url = new URL(`${apiUrl}${TURNSTILE_FRAME_PATH}`);
  url.searchParams.set("key", embedKey);
  url.searchParams.set("origin", pageOrigin);
  return url.toString();
}

/** The frame's address for the check after one that failed, so the server hears what went wrong. */
export function turnstileRetryUrl(frameUrl: string, errorCode: string): string {
  const url = new URL(frameUrl);
  url.searchParams.set("after", errorCode);
  return url.toString();
}

/** Marks the frame's messages, so the widget can tell them from anything else the page posts. */
export const TURNSTILE_MESSAGE_KIND = "elegantsupport:turnstile";

/** What the frame posts to the page, whenever any of it changes. */
export interface TurnstileFrameMessage {
  kind: typeof TURNSTILE_MESSAGE_KIND;
  /** A fresh token, or null before the check passes, once the token expires, and when the check fails. */
  token: string | null;
  /** The check has something to show: a box to tick, or an error. Otherwise the page gives the frame no space. */
  visible: boolean;
  /** Why the check failed: Turnstile's own code, like "300030", or one of ours, like "script-blocked". Null while it hasn't. */
  errorCode: string | null;
}
