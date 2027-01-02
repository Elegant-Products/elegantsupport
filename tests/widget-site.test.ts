import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import type { Ticket, WidgetArticle, WidgetArticleSummary, WidgetCollection, WidgetConfig, WidgetContactMessage, WidgetSite } from "../src/shared/types";
import { agents, customers, kbArticles, tickets, workspaces } from "../src/worker/db/schema";
import { saveBusinessHours } from "../src/worker/domain/business-hours";
import { selectWorkspaceByEmbedKey } from "../src/worker/domain/widget-access";
import { toWorkspace } from "../src/worker/domain/workspace";
import { writeSettingsDocument } from "../src/worker/domain/workspace-settings";
import { turnOnAi } from "./support/ai-world";
import { addKbArticle, addKbCategory } from "./support/knowledge-base-world";
import { addSatisfaction, addWidget, callWidget } from "./support/widget-world";
import { addAgent, addWorkspace, callApi, db, jsonRequest, signInAs, withCookie } from "./support/world";

/** widget.js's own calls: config, article suggestions, an article and the contact form. */

async function widgetWorkspace(changes: Parameters<typeof addWidget>[1] = {}) {
  const workspaceId = await addWorkspace("Lumen Plugins");
  const me = await addAgent(workspaceId);
  const embedKey = await addWidget(workspaceId, { articleSuggestions: true, nameField: "optional", subjectField: "hidden", ...changes });
  return { workspaceId, me, embedKey };
}

function config(embedKey: string, origin?: string): Promise<Response> {
  return callWidget(`/widget/config?key=${embedKey}`, "GET", undefined, { origin });
}

function contactMessage(embedKey: string, changes: Partial<WidgetContactMessage> = {}): WidgetContactMessage {
  return {
    embedKey,
    name: "Marco Rossi",
    email: "marco@example.com",
    subject: "",
    message: "My licence won't activate on staging.",
    website: "",
    turnstileToken: null,
    visitorToken: null,
    ...changes,
  };
}

async function ticketsIn(workspaceId: string) {
  return db.select().from(tickets).where(eq(tickets.workspaceId, workspaceId));
}

describe("the widget's config", () => {
  it("gives the brand, the settings customers see, the strings and who's online, but not the allowed sites", async () => {
    const { workspaceId, embedKey } = await widgetWorkspace();
    await addSatisfaction(workspaceId, { question: "How did we do?", askForComment: false });
    const response = await config(embedKey);
    expect(response.status).toBe(200);
    const body = (await response.json()) as WidgetConfig;
    expect(body.workspaceName).toBe("Lumen Plugins");
    expect(body.brandColor).toMatch(/^#[0-9a-f]{6}$/);
    expect(body.settings.launcherLabel).toBe("Help");
    expect(body.settings.liveChat).toBe(true);
    expect(body.settings).not.toHaveProperty("allowedDomains");
    expect(body.settings).not.toHaveProperty("embedKey");
    expect(body.language).toBe("en");
    expect((body.strings.form as Record<string, unknown>).send).toBe("Send message");
    expect(body.rating).toEqual({ question: "How did we do?", askForComment: false });
    expect(body.teamOnline).toBe(true);
    expect(body.awayUntil === null || !Number.isNaN(Date.parse(body.awayUntil))).toBe(true);
  });

  it("says nobody is online when no teammate is, and has no rating question while ratings are off", async () => {
    const { me, embedKey } = await widgetWorkspace();
    await db.update(agents).set({ availability: "away" }).where(eq(agents.id, me.agentId));
    const body = (await (await config(embedKey)).json()) as WidgetConfig;
    expect(body.teamOnline).toBe(false);
    expect(body.rating).toBeNull();
  });

  it("says the team is away outside business hours only while nobody is online", async () => {
    const { workspaceId, me, embedKey } = await widgetWorkspace();
    const allDay = [{ start: "00:00", end: "23:59" }];
    const today = new Date().toISOString().slice(0, 10);
    const workspace = await db.query.workspaces.findFirst({ where: eq(workspaces.id, workspaceId) });
    await saveBusinessHours(
      db,
      toWorkspace(workspace!),
      {
        timezone: "UTC",
        days: { monday: allDay, tuesday: allDay, wednesday: allDay, thursday: allDay, friday: allDay, saturday: allDay, sunday: allDay },
        holidays: [{ date: today, name: "Closed today" }],
        awayReply: { enabled: false, answersEmail: true, body: "" },
      },
      new Date(),
    );

    const online = (await (await config(embedKey)).json()) as WidgetConfig;
    expect(online.teamOnline).toBe(true);
    expect(online.awayUntil).toBeNull();

    await db.update(agents).set({ availability: "away" }).where(eq(agents.id, me.agentId));
    const away = (await (await config(embedKey)).json()) as WidgetConfig;
    expect(away.teamOnline).toBe(false);
    expect(away.awayUntil).not.toBeNull();
  });

  it("offers AI answers only while the AI teammate is on too", async () => {
    const { workspaceId, embedKey } = await widgetWorkspace({ aiAnswers: true });
    expect(((await (await config(embedKey)).json()) as WidgetConfig).settings.aiAnswers).toBe(false);
    await turnOnAi(workspaceId);
    expect(((await (await config(embedKey)).json()) as WidgetConfig).settings.aiAnswers).toBe(true);
  });

  it("refuses a website that isn't allowed, and allows www. and the helpdesk's own pages", async () => {
    const { embedKey } = await widgetWorkspace();
    expect((await config(embedKey, "https://copycat.example")).status).toBe(403);
    expect((await config(embedKey, "https://www.lumenplugins.com")).status).toBe(200);
    const sameOrigin = await callApi(`/widget/config?key=${embedKey}`);
    expect(sameOrigin.status).toBe(200);
  });

  it("notes every website it loads on, and Allow puts a refused one on the list", async () => {
    const { workspaceId, embedKey } = await widgetWorkspace();
    const admin = await addAgent(workspaceId, { roleId: "admin" });
    const cookie = await signInAs(admin);
    await config(embedKey, "https://www.lumenplugins.com");
    await config(embedKey, "https://shop.lumenplugins.com");
    await config(embedKey, "http://localhost:3000");

    const sites = async () => (await (await callApi("/settings/widget/sites", withCookie(cookie))).json()) as WidgetSite[];
    await vi.waitFor(async () => expect(await sites()).toHaveLength(2));
    const refused = (await sites()).find((site) => site.hostname === "shop.lumenplugins.com");
    expect(refused?.allowed).toBe(false);

    const allowed = await callApi("/settings/widget/allowed-sites", jsonRequest("POST", { hostname: "shop.lumenplugins.com" }, cookie));
    expect(allowed.status).toBe(200);
    expect((await sites()).every((site) => site.allowed)).toBe(true);
    expect((await config(embedKey, "https://shop.lumenplugins.com")).status).toBe(200);
  });

  it("refuses an unknown key and a widget that's turned off", async () => {
    expect((await config("wk_nothing")).status).toBe(404);
    const { embedKey } = await widgetWorkspace({ enabled: false });
    expect((await config(embedKey)).status).toBe(409);
  });

  it("answers the browser's CORS preflight", async () => {
    const response = await callApi("/widget/conversations", {
      method: "OPTIONS",
      headers: { Origin: "https://lumenplugins.com", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type" },
    });
    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://lumenplugins.com");
  });
});

describe("articles in the widget", () => {
  async function workspaceWithArticles() {
    const world = await widgetWorkspace();
    const category = await addKbCategory(world.workspaceId);
    const popular = await addKbArticle(world.workspaceId, category.id, { title: "Install Lumen Forms", views: 90 });
    const emails = await addKbArticle(world.workspaceId, category.id, {
      title: "Notification emails aren't arriving",
      body: "Check your SMTP plugin.",
      views: 40,
    });
    const draft = await addKbArticle(world.workspaceId, category.id, { title: "Emails draft", status: "draft" });
    const trashed = await addKbArticle(world.workspaceId, category.id, { title: "Old emails guide", trashed: true });
    return { ...world, popular, emails, draft, trashed };
  }

  async function suggest(embedKey: string, question: string): Promise<WidgetArticleSummary[]> {
    const response = await callWidget(`/widget/articles?key=${embedKey}&q=${encodeURIComponent(question)}`, "GET", undefined);
    expect(response.status).toBe(200);
    return (await response.json()) as WidgetArticleSummary[];
  }

  it("suggests the most read before a question, then the matching ones, never drafts or Trash", async () => {
    const { embedKey, popular, emails } = await workspaceWithArticles();
    expect((await suggest(embedKey, "")).map((article) => article.id)).toEqual([popular.id, emails.id]);
    expect(await suggest(embedKey, "emails missing")).toEqual([{ id: emails.id, title: "Notification emails aren't arriving" }]);
  });

  it("suggests nothing while suggestions are off", async () => {
    const { workspaceId, embedKey } = await widgetWorkspace({ articleSuggestions: false });
    const category = await addKbCategory(workspaceId);
    await addKbArticle(workspaceId, category.id, { title: "Install Lumen Forms" });
    expect(await suggest(embedKey, "")).toEqual([]);
  });

  it("lists the public categories in the knowledge base's order, each with its articles in its own order", async () => {
    const { workspaceId, embedKey } = await widgetWorkspace();
    const billing = await addKbCategory(workspaceId, { name: "Billing", icon: "cart", position: 1 });
    const start = await addKbCategory(workspaceId, { name: "Getting started", icon: "rocket", position: 0 });
    const empty = await addKbCategory(workspaceId, { name: "Beta", position: 2 });
    const refunds = await addKbArticle(workspaceId, billing.id, { title: "Refunds", views: 900 });
    const activate = await addKbArticle(workspaceId, start.id, { title: "Activate", position: 1, views: 50 });
    const install = await addKbArticle(workspaceId, start.id, { title: "Install", position: 0, views: 5 });
    await addKbArticle(workspaceId, empty.id, { title: "Not ready", status: "draft" });

    const response = await callWidget(`/widget/collections?key=${embedKey}`, "GET", undefined);
    expect(response.status).toBe(200);
    expect((await response.json()) as WidgetCollection[]).toEqual([
      {
        id: start.id,
        name: "Getting started",
        icon: "rocket",
        articles: [
          { id: install.id, title: "Install" },
          { id: activate.id, title: "Activate" },
        ],
      },
      { id: billing.id, name: "Billing", icon: "cart", articles: [{ id: refunds.id, title: "Refunds" }] },
    ]);
    expect((await callWidget(`/widget/collections?key=${embedKey}`, "GET", undefined, { origin: "https://copycat.example" })).status).toBe(403);
  });

  it("leaves a private category out, and lists none while suggestions are off", async () => {
    const { workspaceId, embedKey } = await workspaceWithArticles();
    const settings = { enabled: true, title: "Help", intro: "", publicCategoryIds: [], contactUs: true };
    await writeSettingsDocument(db, workspaceId, "helpCentre", settings, new Date());
    expect(await (await callWidget(`/widget/collections?key=${embedKey}`, "GET", undefined)).json()).toEqual([]);

    const off = await widgetWorkspace({ articleSuggestions: false });
    const category = await addKbCategory(off.workspaceId);
    await addKbArticle(off.workspaceId, category.id, { title: "Install" });
    expect(await (await callWidget(`/widget/collections?key=${off.embedKey}`, "GET", undefined)).json()).toEqual([]);
  });

  it("opens a public article and counts the view; a draft is not found", async () => {
    const { embedKey, emails, draft } = await workspaceWithArticles();
    const response = await callWidget(`/widget/articles/${emails.id}?key=${embedKey}`, "GET", undefined);
    expect(response.status).toBe(200);
    expect((await response.json()) as WidgetArticle).toEqual({
      id: emails.id,
      title: "Notification emails aren't arriving",
      body: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Check your SMTP plugin." }] }],
      },
    });
    const row = await db.query.kbArticles.findFirst({ where: eq(kbArticles.id, emails.id) });
    expect(row?.views).toBe(41);
    expect((await callWidget(`/widget/articles/${draft.id}?key=${embedKey}`, "GET", undefined)).status).toBe(404);
  });

  it("refuses a website that isn't allowed", async () => {
    const { embedKey, emails } = await workspaceWithArticles();
    const origin = "https://copycat.example";
    expect((await callWidget(`/widget/articles?key=${embedKey}`, "GET", undefined, { origin })).status).toBe(403);
    expect((await callWidget(`/widget/articles/${emails.id}?key=${embedKey}`, "GET", undefined, { origin })).status).toBe(403);
  });
});

describe("the widget's contact form", () => {
  it("starts a conversation on the widget channel, as the help centre's form does", async () => {
    const { workspaceId, me, embedKey } = await widgetWorkspace();
    const response = await callWidget("/widget/conversations", "POST", contactMessage(embedKey));
    expect(response.status).toBe(200);
    const [row] = await ticketsIn(workspaceId);
    const cookie = await signInAs(me);
    const ticket = (await (await callApi(`/tickets/${row.id}`, withCookie(cookie))).json()) as Ticket;
    expect(ticket.channel).toBe("widget");
    expect(ticket.subject).toBe("My licence won't activate on staging.");
    expect(ticket.customerName).toBe("Marco Rossi");
    const customer = await db.query.customers.findFirst({ where: eq(customers.id, ticket.customerId) });
    expect(customer?.email).toBe("marco@example.com");
  });

  it("checks the fields the settings ask for, with the widget's own words, and ignores hidden ones", async () => {
    const { workspaceId, embedKey } = await widgetWorkspace({ nameField: "required", subjectField: "hidden" });
    const noName = await callWidget("/widget/conversations", "POST", contactMessage(embedKey, { name: " " }));
    expect(noName.status).toBe(400);
    expect(((await noName.json()) as { message: string }).message).toBe("Enter your name.");
    const badEmail = await callWidget("/widget/conversations", "POST", contactMessage(embedKey, { email: "marco@" }));
    expect(((await badEmail.json()) as { message: string }).message).toBe("Enter an email address like name@company.com.");
    expect(await ticketsIn(workspaceId)).toHaveLength(0);

    const withSubject = await callWidget("/widget/conversations", "POST", contactMessage(embedKey, { subject: "Sneaky subject" }));
    expect(withSubject.status).toBe(200);
    const [row] = await ticketsIn(workspaceId);
    expect(row.subject).toBe("My licence won't activate on staging.");
  });

  it("quietly drops a message with the hidden field filled in", async () => {
    const { workspaceId, embedKey } = await widgetWorkspace();
    const response = await callWidget("/widget/conversations", "POST", contactMessage(embedKey, { website: "https://spam.example" }));
    expect(response.status).toBe(200);
    expect(await ticketsIn(workspaceId)).toHaveLength(0);
  });

  it("refuses a website that isn't allowed, and a widget that's off", async () => {
    const { workspaceId, embedKey } = await widgetWorkspace();
    const elsewhere = await callWidget("/widget/conversations", "POST", contactMessage(embedKey), { origin: "https://copycat.example" });
    expect(elsewhere.status).toBe(403);
    expect(await ticketsIn(workspaceId)).toHaveLength(0);
    const off = await widgetWorkspace({ enabled: false });
    expect((await callWidget("/widget/conversations", "POST", contactMessage(off.embedKey))).status).toBe(409);
    expect(await ticketsIn(off.workspaceId)).toHaveLength(0);
  });

  it("limits how many messages one address can send", async () => {
    const { embedKey } = await widgetWorkspace();
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 7; attempt += 1) {
      const response = await callWidget("/widget/conversations", "POST", contactMessage(embedKey), { ip: "203.0.113.77" });
      statuses.push(response.status);
    }
    expect(statuses.slice(0, 5)).toEqual([200, 200, 200, 200, 200]);
    expect(statuses.at(-1)).toBe(429);
  });
});

describe("workspace isolation", () => {
  it("one workspace's key never reaches another's articles", async () => {
    const mine = await widgetWorkspace();
    const theirs = await widgetWorkspace();
    const category = await addKbCategory(theirs.workspaceId);
    const article = await addKbArticle(theirs.workspaceId, category.id, { title: "Their article" });
    const response = await callWidget(`/widget/articles/${article.id}?key=${mine.embedKey}`, "GET", undefined);
    expect(response.status).toBe(404);
    const suggested = (await (await callWidget(`/widget/articles?key=${mine.embedKey}`, "GET", undefined)).json()) as WidgetArticleSummary[];
    expect(suggested).toEqual([]);
    await callWidget("/widget/conversations", "POST", contactMessage(mine.embedKey));
    expect(await ticketsIn(theirs.workspaceId)).toHaveLength(0);
    expect(await ticketsIn(mine.workspaceId)).toHaveLength(1);
  });
});

describe("the widget's embed key", () => {
  it("is looked up through its index, not by reading every settings row", async () => {
    const query = selectWorkspaceByEmbedKey(db, "wk_anything").toSQL();
    const plan = await env.DB.prepare(`EXPLAIN QUERY PLAN ${query.sql}`)
      .bind(...query.params)
      .all<{ detail: string }>();
    const details = plan.results.map((step) => step.detail).join("\n");
    expect(details).toContain("USING INDEX workspace_settings_embed_key");
  });
});
