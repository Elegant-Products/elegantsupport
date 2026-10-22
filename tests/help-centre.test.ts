import { and, eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { HelpCentreSettingsInput, StoredWidgetSettings } from "../src/shared/types";
import { customers, kbArticles, messages, tickets } from "../src/worker/db/schema";
import { writeSettingsDocument } from "../src/worker/domain/workspace-settings";
import { addHelpCentreWorkspace, addKbArticle, addKbCategory, addMailbox, callHelpCentre, postForm } from "./support/knowledge-base-world";
import { addAgent, addWorkspace, db, signInAs } from "./support/world";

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

  it("list a collection's published articles, most read first, leaving drafts and Trash out", async () => {
    const collection = await addKbCategory(workspaceId, { name: "Billing" });
    await useSettings({ publicCategoryIds: [publicCategory.id, collection.id] });
    await addKbArticle(workspaceId, collection.id, { title: "Seldom read", views: 2 });
    await addKbArticle(workspaceId, collection.id, { title: "Often read", views: 90 });
    await addKbArticle(workspaceId, collection.id, { title: "Still a draft", status: "draft" });
    await addKbArticle(workspaceId, collection.id, { title: "In Trash", trashed: true });
    const { status, html } = await page(`/collections/${collection.slug}`);
    expect(status).toBe(200);
    expect(html.indexOf("Often read")).toBeLessThan(html.indexOf("Seldom read"));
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
    expect((await articleRow(article.id)).views).toBe(6);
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

  it("previews for a signed-in agent of this workspace only, with a banner, without counting views", async () => {
    await useSettings({ enabled: false });
    const article = await addKbArticle(workspaceId, publicCategory.id);
    const agent = await addAgent(workspaceId);
    const cookie = await signInAs(agent);
    const outsider = await signInAs(await addAgent(await addWorkspace("Another company")));

    const preview = await page(`/articles/${article.slug}?preview=1`, { headers: { Cookie: cookie } });
    expect(preview.html).toContain("Preview: your help centre is off");
    expect(preview.html).toContain(`href="/help/collections/${publicCategory.slug}?preview=1"`);
    expect((await articleRow(article.id)).views).toBe(0);
    expect((await page("?preview=1")).html).toContain("This help centre isn&#39;t available");
    expect((await page("?preview=1", { headers: { Cookie: outsider } })).html).toContain("This help centre isn&#39;t available");
  });
});

describe("contact us", () => {
  async function useWidget(change: Partial<StoredWidgetSettings>): Promise<void> {
    const settings: StoredWidgetSettings = {
      enabled: true,
      embedKey: "wk_test",
      allowedDomains: [],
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
      chatEmail: "required",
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
