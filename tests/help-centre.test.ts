import { env, exports } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { HelpCentrePreview, HelpCentreSettingsInput, StoredWidgetSettings } from "../src/shared/types";
import { searchHelpArticles, type SearchIndexArticle } from "../src/shared/help-centre-search";
import { hashToken } from "../src/worker/auth/tokens";
import { customers, helpCentrePreviews, kbArticles, messages, tickets } from "../src/worker/db/schema";
import { createHelpCentrePreview } from "../src/worker/domain/help-centre-preview";
import { saveKbArticle, updateKbCategory } from "../src/worker/domain/knowledge-base";
import { getHelpCentreHosting, setHelpCentreHosting } from "../src/worker/extensions";
import { writeSettingsDocument } from "../src/worker/domain/workspace-settings";
import { memberFor } from "./support/email-world";
import { addHelpCentreWorkspace, addKbArticle, addKbCategory, addMailbox, callHelpCentre, postForm } from "./support/knowledge-base-world";
import { addAgent, addWorkspace, callApi, db, jsonRequest, signInAs } from "./support/world";

/**
 * The public help centre, rendered by the Worker at /help. Every test shares
 * one help-centre workspace (the open app serves one); each sets the
 * settings it needs first.
 */

let workspaceId: string;
let publicCategory: { id: string; slug: string };
let privateCategory: { id: string; slug: string };

async function useSettings(change: Partial<HelpCentreSettingsInput>): Promise<void> {
  const settings: HelpCentreSettingsInput = {
    enabled: true,
    title: "Lumen Help Centre",
    intro: "Guides and answers.",
    publicCategoryIds: [publicCategory.id],
    contactUs: true,
    ...change,
  };
  await writeSettingsDocument(db, workspaceId, "helpCentre", settings, new Date());
}

async function page(path: string, init: RequestInit = {}): Promise<{ status: number; html: string }> {
  const response = await callHelpCentre(path, init);
  return { status: response.status, html: await response.text() };
}

async function articleRow(articleId: string) {
  const row = await db.query.kbArticles.findFirst({ where: eq(kbArticles.id, articleId) });
  if (!row) {
    throw new Error("No such article");
  }
  return row;
}

beforeAll(async () => {
  workspaceId = await addHelpCentreWorkspace();
  publicCategory = await addKbCategory(workspaceId, { name: "Getting started", position: 0 });
  privateCategory = await addKbCategory(workspaceId, { name: "Beta features", position: 1 });
});

beforeEach(async () => {
  await useSettings({});
});

describe("the help centre's pages", () => {
  it("send a renamed collection's old address to its new one for good, but not a private collection's", async () => {
    const renamed = await addKbCategory(workspaceId, { name: "Old billing", position: 2 });
    const hidden = await addKbCategory(workspaceId, { name: "Old beta", position: 3 });
    await useSettings({ publicCategoryIds: [publicCategory.id, renamed.id] });
    await updateKbCategory(db, workspaceId, renamed.id, { name: "Plans and billing", description: "", icon: "cart" });
    await updateKbCategory(db, workspaceId, hidden.id, { name: "Labs", description: "", icon: "flask" });

    const response = await callHelpCentre(`/collections/${renamed.slug}`, { redirect: "manual" });
    expect(response.status).toBe(301);
    expect(response.headers.get("Location")).toBe("/help/collections/plans-and-billing");
    expect((await page(`/collections/${hidden.slug}`)).status).toBe(404);
  });

  it("send a renamed article's old address to its new one for good, until another article takes it", async () => {
    const member = await memberFor(await addAgent(workspaceId));
    const input = { categoryId: publicCategory.id, body: "Open Billing.", status: "published" as const };
    const article = await saveKbArticle(db, member, { ...input, title: "Paying by card" }, new Date());
    await saveKbArticle(db, member, { ...input, id: article.id, title: "Paying by card or bank" }, new Date());
    await saveKbArticle(db, member, { ...input, id: article.id, title: "Ways to pay" }, new Date());

    for (const oldSlug of ["paying-by-card", "paying-by-card-or-bank"]) {
      const response = await callHelpCentre(`/articles/${oldSlug}`, { redirect: "manual" });
      expect(response.status).toBe(301);
      expect(response.headers.get("Location")).toBe("/help/articles/ways-to-pay");
    }

    await saveKbArticle(db, member, { ...input, title: "Paying by card" }, new Date());
    expect((await page("/articles/paying-by-card")).status).toBe(200);
    // Taken off the help centre, its old addresses lead nowhere either.
    await saveKbArticle(db, member, { ...input, id: article.id, title: "Ways to pay", status: "draft" }, new Date());
    expect((await page("/articles/paying-by-card-or-bank")).status).toBe(404);
  });

  it("send an address with a slash at the end to the page without it, on this site only", async () => {
    const moves = [
      ["/", "/help"],
      ["/articles/install/", "/help/articles/install"],
      ["/collections/billing/?from=email", "/help/collections/billing?from=email"],
      ["//example.com/", "/help/example.com"],
    ];
    for (const [path, newAddress] of moves) {
      const response = await callHelpCentre(path, { redirect: "manual" });
      expect(response.status).toBe(301);
      expect(response.headers.get("Location")).toBe(newAddress);
    }
  });

  it("list every public page in the sitemap, with when it last changed, and nothing private", async () => {
    const collection = await addKbCategory(workspaceId, { name: "Sitemap" });
    const empty = await addKbCategory(workspaceId, { name: "Nothing yet" });
    await useSettings({ publicCategoryIds: [collection.id, empty.id] });
    const older = await addKbArticle(workspaceId, collection.id, { updatedAt: "2026-01-02T00:00:00.000Z" });
    const newer = await addKbArticle(workspaceId, collection.id, { updatedAt: "2026-03-04T00:00:00.000Z" });
    const draft = await addKbArticle(workspaceId, collection.id, { status: "draft" });
    const hidden = await addKbArticle(workspaceId, privateCategory.id);

    const response = await callHelpCentre("/sitemap.xml");
    const xml = await response.text();
    const address = "https://helpdesk.example.com/help";
    expect(response.headers.get("Content-Type")).toBe("application/xml; charset=utf-8");
    expect(xml).toContain(`<url><loc>${address}</loc><lastmod>2026-03-04T00:00:00.000Z</lastmod></url>`);
    expect(xml).toContain(`<loc>${address}/collections/${collection.slug}</loc><lastmod>2026-03-04T00:00:00.000Z</lastmod>`);
    expect(xml).toContain(`<loc>${address}/articles/${older.slug}</loc><lastmod>2026-01-02T00:00:00.000Z</lastmod>`);
    expect(xml).toContain(newer.slug);
    for (const slug of [empty.slug, draft.slug, hidden.slug]) {
      expect(xml).not.toContain(slug);
    }
  });

  it("are named to search engines by /robots.txt, through the sitemap", async () => {
    const response = await exports.default.fetch(new Request("https://helpdesk.example.com/robots.txt"));
    expect(response.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
    expect(await response.text()).toBe("User-agent: *\nAllow: /\n\nSitemap: https://helpdesk.example.com/help/sitemap.xml\n");
  });

  it("show public collections on the home page, with the title, description and canonical address", async () => {
    await addKbArticle(workspaceId, publicCategory.id, { title: "Install the plugin" });
    const { status, html } = await page("");
    expect(status).toBe(200);
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain("<title>Lumen Help Centre</title>");
    expect(html).toContain('<meta name="description" content="Guides and answers."/>');
    expect(html).toContain('<link rel="canonical" href="https://helpdesk.example.com/help"/>');
    expect(html).not.toContain("noindex");
    expect(html).toContain("Getting started");
    expect(html).not.toContain("Beta features");
  });

  it("list a collection's published articles in its own order, leaving drafts and Trash out", async () => {
    const collection = await addKbCategory(workspaceId, { name: "Billing" });
    await useSettings({ publicCategoryIds: [publicCategory.id, collection.id] });
    await addKbArticle(workspaceId, collection.id, { title: "Second", position: 1, views: 90 });
    await addKbArticle(workspaceId, collection.id, { title: "First", position: 0, views: 2 });
    await addKbArticle(workspaceId, collection.id, { title: "Still a draft", status: "draft" });
    await addKbArticle(workspaceId, collection.id, { title: "In Trash", trashed: true });
    const { status, html } = await page(`/collections/${collection.slug}`);
    expect(status).toBe(200);
    expect(html.indexOf(">First<")).toBeGreaterThan(-1);
    expect(html.indexOf(">First<")).toBeLessThan(html.indexOf(">Second<"));
    expect(html).not.toContain("Still a draft");
    expect(html).not.toContain("In Trash");
    expect(html).toContain('"@type":"BreadcrumbList"');
  });

  it("render an article: contents for three headings, related articles, safe links and images for the viewer, and a view counted", async () => {
    const body = [
      "## Install\n\nDownload it. <script>alert(1)</script>",
      "## Activate\n\n[Bad link](javascript:alert(1)) and [good link](https://example.com).",
      "## Update\n\n![Licence screen](https://example.com/licence.png)",
    ].join("\n\n");
    const article = await addKbArticle(workspaceId, publicCategory.id, { title: "Set it up", body, views: 5 });
    await addKbArticle(workspaceId, publicCategory.id, { title: "A related one", views: 1 });

    const { status, html } = await page(`/articles/${article.slug}`);
    expect(status).toBe(200);
    expect(html).toContain("<title>Set it up | Lumen Help Centre</title>");
    expect(html).toContain('<h2 id="install">');
    expect(html).toContain('href="#activate"');
    expect(html).toContain("On this page");
    expect(html).toContain("A related one");
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).not.toContain('href="javascript');
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('data-viewer-index="0"');
    expect(html).toContain("/help-centre/viewer.js");
    // Counted after the page is sent.
    await vi.waitFor(async () => expect((await articleRow(article.id)).views).toBe(6));
  });

  it("render tables, and a video as a link that opens the player", async () => {
    const body = [
      "| Plan | Price |\n| --- | :-: |\n| **Pro** | 9 \\| 19 |",
      "![Watch <the> tour](https://youtu.be/FFMCvw1cy78)",
      "![Licence screen](https://example.com/licence.png)",
    ].join("\n\n");
    const article = await addKbArticle(workspaceId, publicCategory.id, { title: "Plans", body });

    const { html } = await page(`/articles/${article.slug}`);
    expect(html).toContain("<th><p>Plan</p></th>");
    expect(html).toContain("<td><p><strong>Pro</strong></p></td>");
    expect(html).toContain('<td style="text-align:center"><p>9 | 19</p></td>');
    expect(html).toContain('href="https://www.youtube.com/watch?v=FFMCvw1cy78"');
    expect(html).toContain('aria-label="Play video: Watch &lt;the&gt; tour"');
    expect(html).toContain("/help-centre/video.js");
    // The video isn't one of the viewer's images.
    expect(html).toContain('data-viewer-index="0"');
    expect(html).not.toContain('data-viewer-index="1"');
  });

  it("answer a draft, a private article or an unknown address with the not-found page, kept out of search engines", async () => {
    const draft = await addKbArticle(workspaceId, publicCategory.id, { status: "draft" });
    const hidden = await addKbArticle(workspaceId, privateCategory.id);
    for (const path of [`/articles/${draft.slug}`, `/articles/${hidden.slug}`, `/collections/${privateCategory.slug}`, "/nowhere"]) {
      const { status, html } = await page(path);
      expect(status).toBe(404);
      expect(html).toContain('<meta name="robots" content="noindex"/>');
      expect(html).toContain("We couldn&#39;t find that page");
    }
  });

  it("search every word, best match first, with the words marked, and keep results out of search engines", async () => {
    const inTitle = await addKbArticle(workspaceId, publicCategory.id, { title: "Refund an order", body: "Open the order." });
    const inText = await addKbArticle(workspaceId, publicCategory.id, { title: "Orders", body: "How to refund an order." });
    await addKbArticle(workspaceId, publicCategory.id, { title: "Refund a draft", body: "order", status: "draft" });
    const { html } = await page("/search?q=refund%20order");
    expect(html).toContain('<meta name="robots" content="noindex"/>');
    expect(html).toContain("2 results for");
    expect(html.indexOf(inTitle.slug)).toBeLessThan(html.indexOf(inText.slug));
    expect(html).toContain('<mark class="rounded-sm bg-brand-100 text-ink">Refund</mark>');
    expect(html).not.toContain("Refund a draft");
    expect((await page("/search?q=x")).html).toContain("Type what you&#39;re looking for");
  });
});

describe("the search box's live matches", () => {
  it("search an index of every public article's plain text, kept by the browser and out of search engines", async () => {
    const collection = await addKbCategory(workspaceId, { name: "Exports" });
    await useSettings({ publicCategoryIds: [collection.id] });
    const article = await addKbArticle(workspaceId, collection.id, { title: "Export invoices", body: "## Start\n\nOpen **Billing**.", views: 9 });
    await addKbArticle(workspaceId, collection.id, { title: "Seldom read" });
    await addKbArticle(workspaceId, collection.id, { title: "A draft", status: "draft" });
    await addKbArticle(workspaceId, privateCategory.id, { title: "Private" });

    const response = await callHelpCentre("/search/index.json");
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(response.headers.get("Cache-Control")).toBe("private, max-age=300");
    const index = await response.json<SearchIndexArticle[]>();
    expect(index.map((row) => row.title)).toEqual(["Export invoices", "Seldom read"]);
    expect(index[0]).toEqual({ url: `/help/articles/${article.slug}`, title: "Export invoices", collection: "Exports", text: "Start Open Billing." });
  });

  it("find articles with every word, title matches first, then most read", () => {
    const articles = [
      { title: "Orders", text: "How to refund an order." },
      { title: "Refund an order", text: "Open the order." },
      { title: "Refunds", text: "Nothing else." },
      { title: "Policy", text: "An order can have a refund." },
    ];
    const titles = searchHelpArticles(articles, " Refund ORDER ").map((result) => result.article.title);
    expect(titles).toEqual(["Refund an order", "Orders", "Policy"]);
    expect(searchHelpArticles(articles, "r")).toEqual([]);
  });
});

describe("the side menu", () => {
  it("lists every public collection's articles, with the page being read marked and its collection open", async () => {
    const other = await addKbCategory(workspaceId, { name: "Reports", position: 3 });
    await useSettings({ publicCategoryIds: [publicCategory.id, other.id] });
    const read = await addKbArticle(workspaceId, other.id, { title: "Weekly report" });
    const hidden = await addKbArticle(workspaceId, privateCategory.id, { title: "Not public yet" });
    const { html } = await page(`/articles/${read.slug}`);
    expect(html).toContain(`<a href="/help/articles/${read.slug}" aria-current="page"`);
    expect(html).toContain("Getting started");
    expect(html).not.toContain(hidden.slug);
    expect(html.match(/<details class="group" open/g)).toHaveLength(1);
  });
});

describe("was this helpful?", () => {
  it("counts one answer per browser and then says thanks", async () => {
    const article = await addKbArticle(workspaceId, publicCategory.id);
    const voted = await callHelpCentre(`/articles/${article.slug}/vote`, postForm({ helpful: "yes" }));
    expect(voted.status).toBe(303);
    expect(voted.headers.get("Location")).toBe(`/help/articles/${article.slug}#vote`);
    const cookie = (voted.headers.get("Set-Cookie") ?? "").split(";")[0];
    expect(cookie).toBe(`__Host-es_helpful=${encodeURIComponent(`${article.id}:y`)}`);

    await callHelpCentre(`/articles/${article.slug}/vote`, postForm({ helpful: "no" }, cookie));
    const row = await articleRow(article.id);
    expect([row.helpfulCount, row.notHelpfulCount]).toEqual([1, 0]);
    expect((await page(`/articles/${article.slug}`, { headers: { Cookie: cookie } })).html).toContain("Thanks for letting us know.");
  });

  it("refuses a vote posted from another site", async () => {
    const article = await addKbArticle(workspaceId, publicCategory.id);
    const init = postForm({ helpful: "no" });
    init.headers = { ...(init.headers as Record<string, string>), Origin: "https://evil.example" };
    expect((await callHelpCentre(`/articles/${article.slug}/vote`, init)).status).toBe(403);
    expect((await articleRow(article.id)).notHelpfulCount).toBe(0);
  });
});

describe("a help centre that's off", () => {
  it("shows customers the not-available page", async () => {
    await useSettings({ enabled: false });
    const { html } = await page("");
    expect(html).toContain("This help centre isn&#39;t available");
    expect(html).toContain('<meta name="robots" content="noindex"/>');
  });
});

describe("previewing a help centre that's off", () => {
  async function mintPreview(cookie: string): Promise<Response> {
    return callApi("/settings/help-centre/preview", jsonRequest("POST", {}, cookie));
  }

  async function previewUrl(cookie: string): Promise<URL> {
    const { url } = (await (await mintPreview(cookie)).json()) as HelpCentrePreview;
    return new URL(url);
  }

  /** Opens an address as the browser would, on whichever host it names, without following redirects. */
  function open(url: string, cookie?: string): Promise<Response> {
    const headers: Record<string, string> = {};
    if (cookie) {
      headers.Cookie = cookie;
    }
    return exports.default.fetch(new Request(url, { headers, redirect: "manual" }));
  }

  function previewCookieFrom(response: Response): string {
    return (response.headers.get("Set-Cookie") ?? "").split(";")[0];
  }

  it("mints a ten-minute link for any signed-in member of the workspace, and keeps only the token's hash", async () => {
    const agent = await addAgent(workspaceId, { roleId: "agent" });
    const minted = await mintPreview(await signInAs(agent));
    expect(minted.status).toBe(200);
    const url = new URL(((await minted.json()) as HelpCentrePreview).url);
    expect(`${url.origin}${url.pathname}`).toBe("https://helpdesk.example.com/help");
    const token = url.searchParams.get("preview") ?? "";
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    const row = await db.query.helpCentrePreviews.findFirst({ where: eq(helpCentrePreviews.tokenHash, await hashToken(token)) });
    expect(row?.workspaceId).toBe(workspaceId);
    const lifetime = Date.parse(row?.expiresAt ?? "") - Date.parse(row?.createdAt ?? "");
    expect(lifetime).toBe(10 * 60_000);

    expect((await callApi("/settings/help-centre/preview", jsonRequest("POST", {}))).status).toBe(401);
  });

  it("opens the help centre on any host serving it, then keeps the preview going with a cookie instead of the token", async () => {
    await useSettings({ enabled: false });
    const article = await addKbArticle(workspaceId, publicCategory.id);
    const url = await previewUrl(await signInAs(await addAgent(workspaceId)));
    const token = url.searchParams.get("preview") ?? "";

    // The link works on another host, and the address drops the token.
    const opened = await open(`https://help.elsewhere.example/help/articles/${article.slug}?preview=${token}&ref=settings`);
    expect(opened.status).toBe(303);
    expect(opened.headers.get("Location")).toBe(`/help/articles/${article.slug}?ref=settings`);
    expect(opened.headers.get("Cache-Control")).toBe("no-store");
    const cookie = previewCookieFrom(opened);
    expect(cookie).toBe(`__Host-es_preview=${token}`);

    const preview = await open(`${url.origin}/help/articles/${article.slug}`, cookie);
    expect(preview.status).toBe(200);
    expect(preview.headers.get("Cache-Control")).toBe("no-store");
    expect(preview.headers.get("X-Robots-Tag")).toBe("noindex");
    const html = await preview.text();
    expect(html).toContain("Preview: your help centre is off");
    expect(html).toContain('<meta name="robots" content="noindex"/>');
    expect(html).toContain(`<link rel="canonical" href="https://helpdesk.example.com/help/articles/${article.slug}"/>`);
    expect(html).toContain(`href="/help/collections/${publicCategory.slug}"`);
    expect(html).not.toContain(token);
    expect((await articleRow(article.id)).views).toBe(0);

    // Without the cookie it's still off.
    expect(await (await open(`${url.origin}/help/articles/${article.slug}`)).text()).toContain("This help centre isn&#39;t available");
  });

  it("says a link has expired after ten minutes, and the cookie stops previewing", async () => {
    await useSettings({ enabled: false });
    const elevenMinutesAgo = new Date(Date.now() - 11 * 60_000);
    const old = await createHelpCentrePreview(db, workspaceId, "https://helpdesk.example.com/help", elevenMinutesAgo);
    const token = new URL(old.url).searchParams.get("preview") ?? "";

    const expired = await open(old.url);
    expect(expired.status).toBe(410);
    expect(expired.headers.get("Cache-Control")).toBe("no-store");
    expect(expired.headers.get("Set-Cookie")).toBeNull();
    const html = await expired.text();
    expect(html).toContain("This preview link has expired");
    expect(html).toContain("Open Preview again from Settings → Help centre.");
    expect(html).toContain('<meta name="robots" content="noindex"/>');

    expect(await (await open("https://helpdesk.example.com/help", `__Host-es_preview=${token}`)).text()).toContain("This help centre isn&#39;t available");
  });

  it("refuses another workspace's link and cookie", async () => {
    await useSettings({ enabled: false });
    const outsider = await signInAs(await addAgent(await addWorkspace("Another company")));
    const url = await previewUrl(outsider);
    const token = url.searchParams.get("preview") ?? "";

    expect((await open(`https://helpdesk.example.com/help?preview=${token}`)).status).toBe(410);
    expect(await (await open("https://helpdesk.example.com/help", `__Host-es_preview=${token}`)).text()).toContain("This help centre isn&#39;t available");
  });

  it("is only a preview while the help centre is off: once on, everyone sees the same pages", async () => {
    const url = await previewUrl(await signInAs(await addAgent(workspaceId)));
    const opened = await open(url.toString());
    const page = await open("https://helpdesk.example.com/help", previewCookieFrom(opened));
    expect(page.headers.get("Cache-Control")).toBeNull();
    const html = await page.text();
    expect(html).not.toContain("Preview: your help centre is off");
    expect(html).not.toContain("noindex");
  });
});

describe("contact us", () => {
  async function useWidget(change: Partial<StoredWidgetSettings>): Promise<void> {
    const settings: StoredWidgetSettings = {
      enabled: true,
      embedKey: "wk_test",
      allowedDomains: [],
      layout: "tabs",
      position: "right",
      launcherLabel: "",
      welcomeMessage: "",
      articleSuggestions: true,
      aiAnswers: false,
      nameField: "required",
      subjectField: "hidden",
      attachments: true,
      spamProtection: true,
      liveChat: false,
      aiFirstResponder: false,
      ...change,
    };
    await writeSettingsDocument(db, workspaceId, "widget", settings, new Date());
  }

  async function ticketsFrom(email: string) {
    const customer = await db.query.customers.findFirst({ where: and(eq(customers.workspaceId, workspaceId), eq(customers.email, email)) });
    if (!customer) {
      return [];
    }
    return db.select().from(tickets).where(eq(tickets.customerId, customer.id));
  }

  it("shows the widget's form, with the fields its settings ask for and the search already in the message", async () => {
    await useWidget({ nameField: "required", subjectField: "hidden" });
    const { status, html } = await page("/contact?message=refund%20policy");
    expect(status).toBe(200);
    expect(html).toContain('name="name"');
    expect(html).not.toContain('name="subject"');
    expect(html).toContain(">refund policy</textarea>");
  });

  it("refuses a form with what's missing, keeping what was typed", async () => {
    await useWidget({ nameField: "required" });
    const { status, html } = await page("/contact", postForm({ name: "", email: "not-an-email", message: "Hello" }));
    expect(status).toBe(422);
    expect(html).toContain("Enter your name.");
    expect(html).toContain("Enter an email address like name@company.com.");
    expect(html).toContain(">Hello</textarea>");
  });

  it("creates a ticket from a new customer on the widget channel", async () => {
    await addMailbox(workspaceId);
    await useWidget({ nameField: "optional", subjectField: "hidden" });
    const email = `reader-${crypto.randomUUID()}@example.com`;
    const { status, html } = await page("/contact", postForm({ name: "Ana", email, message: "My licence key won't activate.\nIt says expired." }));
    expect(status).toBe(200);
    expect(html).toContain("We got your message");
    const [ticket] = await ticketsFrom(email);
    expect(ticket).toMatchObject({ subject: "My licence key won't activate.", channel: "widget", status: "open", assigneeKind: "none", unread: true });
    const thread = await db.select().from(messages).where(eq(messages.ticketId, ticket.id));
    expect(thread.map((message) => [message.kind, message.authorName, message.body])).toEqual([
      ["customer", "Ana", "My licence key won't activate.\nIt says expired."],
    ]);

    await page("/contact", postForm({ name: "Ana", email: email.toUpperCase(), message: "One more thing." }));
    const both = await ticketsFrom(email);
    expect(both).toHaveLength(2);
    expect(both[1].number).toBe(both[0].number + 1);
  });

  it("limits how many messages one address can send, as the widget's form does", async () => {
    await addMailbox(workspaceId);
    await useWidget({ nameField: "optional", subjectField: "hidden" });
    const ipAddress = "198.51.100.23";
    const statuses: number[] = [];
    let lastPage = "";
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const email = `limited-${crypto.randomUUID()}@example.com`;
      const sent = await page("/contact", postForm({ name: "Ana", email, message: "Hello" }, undefined, ipAddress));
      statuses.push(sent.status);
      lastPage = sent.html;
    }
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
    expect(lastPage).toContain("a lot of messages at once");
  });

  it("quietly drops a form a bot filled in", async () => {
    const email = `bot-${crypto.randomUUID()}@example.com`;
    const { html } = await page("/contact", postForm({ name: "Bot", email, message: "Buy now", website: "https://spam.example" }));
    expect(html).toContain("We got your message");
    expect(await ticketsFrom(email)).toEqual([]);
  });

  it("isn't there when Contact us is off", async () => {
    await useSettings({ contactUs: false });
    expect((await page("/contact")).status).toBe(404);
    expect((await page("/contact", postForm({ name: "Ana", email: "ana@example.com", message: "Hi" }))).status).toBe(404);
  });

  it("saves nothing on the public demo: the same answers, but no ticket, vote or view", async () => {
    await addMailbox(workspaceId);
    await useWidget({ nameField: "optional", subjectField: "hidden", spamProtection: false });
    const article = await addKbArticle(workspaceId, publicCategory.id);
    const email = `demo-${crypto.randomUUID()}@example.com`;
    Object.assign(env, { DEMO_NOTHING_SAVED: "true" });
    try {
      const sent = await page("/contact", postForm({ name: "Ana", email, message: "Hello from the demo" }));
      expect(sent.status).toBe(200);
      expect(sent.html).toContain("We got your message");
      expect(await ticketsFrom(email)).toEqual([]);

      const voted = await callHelpCentre(`/articles/${article.slug}/vote`, postForm({ helpful: "yes" }));
      const cookie = (voted.headers.get("Set-Cookie") ?? "").split(";")[0];
      const read = await page(`/articles/${article.slug}`, { headers: { Cookie: cookie } });
      expect(read.html).toContain("Thanks for letting us know.");
      const row = await articleRow(article.id);
      expect([row.views, row.helpfulCount, row.notHelpfulCount]).toEqual([0, 0, 0]);
    } finally {
      Object.assign(env, { DEMO_NOTHING_SAVED: "" });
    }
  });
});

describe("help centre workspace isolation", () => {
  it("never shows another workspace's articles or counts votes on them", async () => {
    const theirs = await addWorkspace("Another company");
    const theirCategory = await addKbCategory(theirs);
    const theirArticle = await addKbArticle(theirs, theirCategory.id, { title: "Their secret plan" });
    await writeSettingsDocument(
      db,
      theirs,
      "helpCentre",
      { enabled: true, title: "Theirs", intro: "", publicCategoryIds: [theirCategory.id], contactUs: true },
      new Date(),
    );

    expect((await page(`/articles/${theirArticle.slug}`)).status).toBe(404);
    expect((await page(`/collections/${theirCategory.slug}`)).status).toBe(404);
    expect((await page("/search?q=secret%20plan")).html).not.toContain("Their secret plan");
    expect((await callHelpCentre(`/articles/${theirArticle.slug}/vote`, postForm({ helpful: "yes" }))).status).toBe(404);
    expect((await articleRow(theirArticle.id)).helpfulCount).toBe(0);
  });
});

describe("a help centre with a host of its own", () => {
  const ADDRESS = "https://help.lumen.example";

  it("links to its pages from the host's root, with no /help", async () => {
    const openHosting = getHelpCentreHosting();
    setHelpCentreHosting({
      helpCentreFor: async (database, request, appOrigin) => {
        const hosted = await openHosting.helpCentreFor(database, request, appOrigin);
        return hosted && { ...hosted, address: ADDRESS };
      },
      addressOf: async () => ADDRESS,
    });
    try {
      const article = await addKbArticle(workspaceId, publicCategory.id, { title: "Hosted at the root", status: "published" });
      const { html } = await page(`/articles/${article.slug}`);
      expect(html).toContain(`<link rel="canonical" href="${ADDRESS}/articles/${article.slug}"/>`);
      expect(html).toContain('href="/"');
      expect(html).toContain('action="/search"');
      expect(html).toContain('data-index-url="/search/index.json"');
      expect(html).toContain(`href="/collections/${publicCategory.slug}"`);
      expect(html).toContain(`action="/articles/${article.slug}/vote"`);
      expect(html).not.toMatch(/(href|action|data-index-url)="\/help(\/|")/);
    } finally {
      setHelpCentreHosting(openHosting);
    }
  });
});
