import { describe, expect, it } from "vitest";
import type { KbArticle, KbCategory } from "../src/shared/types";
import { addKbArticle, addKbCategory } from "./support/knowledge-base-world";
import { addAgent, addWorkspace, callApi, jsonRequest, signInAs, withCookie } from "./support/world";

async function signedInWorkspace(roleId = "admin") {
  const workspaceId = await addWorkspace();
  const me = await addAgent(workspaceId, { roleId });
  const cookie = await signInAs(me);
  return { workspaceId, me, cookie };
}

async function getJson<Result>(cookie: string, path: string): Promise<Result> {
  const response = await callApi(path, withCookie(cookie));
  expect(response.status).toBe(200);
  return (await response.json()) as Result;
}

function saveArticle(cookie: string, body: unknown): Promise<Response> {
  return callApi("/kb/articles", jsonRequest("POST", body, cookie));
}

describe("knowledge base lists", () => {
  it("count each category's articles, drafts included and Trash left out, in the knowledge base's order", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const second = await addKbCategory(workspaceId, { name: "Billing", position: 1 });
    const first = await addKbCategory(workspaceId, { name: "Start", position: 0 });
    await addKbArticle(workspaceId, first.id);
    await addKbArticle(workspaceId, first.id, { status: "draft" });
    await addKbArticle(workspaceId, first.id, { trashed: true });

    const categories = await getJson<KbCategory[]>(cookie, "/kb/categories");
    expect(categories.map((category) => [category.name, category.articleCount])).toEqual([
      ["Start", 2],
      ["Billing", 0],
    ]);
    expect(categories[1].id).toBe(second.id);
  });

  it("list every article newest first and a category's in its order, without Trash", async () => {
    const { workspaceId, me, cookie } = await signedInWorkspace();
    const start = await addKbCategory(workspaceId);
    const billing = await addKbCategory(workspaceId);
    const older = await addKbArticle(workspaceId, start.id, { position: 0, updatedAt: "2026-01-01T00:00:00.000Z", authorAgentId: me.agentId });
    const newer = await addKbArticle(workspaceId, start.id, { position: 1, updatedAt: "2026-02-01T00:00:00.000Z" });
    const elsewhere = await addKbArticle(workspaceId, billing.id);
    await addKbArticle(workspaceId, start.id, { trashed: true });

    const all = await getJson<KbArticle[]>(cookie, "/kb/articles");
    expect(all.map((article) => article.id)).toEqual([elsewhere.id, newer.id, older.id]);
    const inStart = await getJson<KbArticle[]>(cookie, `/kb/articles?categoryId=${start.id}`);
    expect(inStart.map((article) => article.id)).toEqual([older.id, newer.id]);
    expect(inStart[0].authorName).toBe(me.name);
    expect(inStart[0].helpfulVotes).toEqual({ helpful: 0, notHelpful: 0 });
  });

  it("open an article in Trash, so the editor can offer to restore it", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const category = await addKbCategory(workspaceId);
    const trashed = await addKbArticle(workspaceId, category.id, { trashed: true });
    const article = await getJson<KbArticle>(cookie, `/kb/articles/${trashed.id}`);
    expect(article.trashedAt).not.toBeNull();
  });

  it("are open to every member, including agents who can't edit them", async () => {
    const { workspaceId, cookie } = await signedInWorkspace("agent");
    const category = await addKbCategory(workspaceId);
    await addKbArticle(workspaceId, category.id);
    expect((await callApi("/kb/articles", withCookie(cookie))).status).toBe(200);
  });
});

describe("saving an article", () => {
  it("creates it with a slug from its title, written by the agent saving it", async () => {
    const { workspaceId, me, cookie } = await signedInWorkspace();
    const category = await addKbCategory(workspaceId);
    const response = await saveArticle(cookie, {
      categoryId: category.id,
      title: "  Send through SMTP!  ",
      body: "## Set up\n\nOpen **Settings**.",
      status: "published",
    });
    expect(response.status).toBe(200);
    const article = (await response.json()) as KbArticle;
    expect(article).toMatchObject({ title: "Send through SMTP!", slug: "send-through-smtp", status: "published", views: 0, authorName: me.name });
    expect(article.body).toBe("## Set up\n\nOpen **Settings**.");
  });

  it("gives a second article with the same title its own address", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const category = await addKbCategory(workspaceId);
    const input = { categoryId: category.id, title: "Refunds", body: "Ask us.", status: "published" };
    const first = (await (await saveArticle(cookie, input)).json()) as KbArticle;
    const second = (await (await saveArticle(cookie, input)).json()) as KbArticle;
    expect([first.slug, second.slug]).toEqual(["refunds", "refunds-2"]);
  });

  it("updates title, body, status and category, keeping its author, views and votes", async () => {
    const { workspaceId, me, cookie } = await signedInWorkspace();
    const author = await addAgent(workspaceId);
    const start = await addKbCategory(workspaceId);
    const billing = await addKbCategory(workspaceId);
    const existing = await addKbArticle(workspaceId, start.id, { views: 40, authorAgentId: author.agentId });
    const response = await saveArticle(cookie, { id: existing.id, categoryId: billing.id, title: "Renew a licence", body: "Go to Account.", status: "draft" });
    const article = (await response.json()) as KbArticle;
    expect(article).toMatchObject({ id: existing.id, categoryId: billing.id, slug: "renew-a-licence", status: "draft", views: 40, authorName: author.name });
    expect(article.authorName).not.toBe(me.name);
  });

  it("refuses to publish an empty article, and a title that's missing or too long", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const category = await addKbCategory(workspaceId);
    expect((await saveArticle(cookie, { categoryId: category.id, title: "Empty", body: "  ", status: "published" })).status).toBe(422);
    expect((await saveArticle(cookie, { categoryId: category.id, title: "Empty draft", body: "", status: "draft" })).status).toBe(200);
    expect((await saveArticle(cookie, { categoryId: category.id, title: "   ", body: "Text", status: "draft" })).status).toBe(400);
    expect((await saveArticle(cookie, { categoryId: category.id, title: "x".repeat(121), body: "Text", status: "draft" })).status).toBe(400);
  });

  it("needs editKnowledgeBase", async () => {
    const { workspaceId, cookie } = await signedInWorkspace("agent");
    const category = await addKbCategory(workspaceId);
    const response = await saveArticle(cookie, { categoryId: category.id, title: "Mine", body: "Text", status: "draft" });
    expect(response.status).toBe(403);
  });
});

describe("ordering a category's articles", () => {
  const idsIn = async (cookie: string, categoryId: string) =>
    (await getJson<KbArticle[]>(cookie, `/kb/articles?categoryId=${categoryId}`)).map((each) => each.id);

  it("saves the order, refusing one that leaves an article out or names another category's", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const category = await addKbCategory(workspaceId);
    const other = await addKbCategory(workspaceId, { name: "Other", position: 1 });
    const first = await addKbArticle(workspaceId, category.id, { position: 0 });
    const second = await addKbArticle(workspaceId, category.id, { position: 1 });
    const draft = await addKbArticle(workspaceId, category.id, { position: 2, status: "draft" });
    await addKbArticle(workspaceId, category.id, { position: 3, trashed: true });
    const elsewhere = await addKbArticle(workspaceId, other.id, { position: 5 });
    const order = (articleIds: string[]) => callApi(`/kb/categories/${category.id}/articles/order`, jsonRequest("PUT", { articleIds }, cookie));

    const response = await order([draft.id, first.id, second.id]);
    expect(response.status).toBe(200);
    expect(((await response.json()) as KbArticle[]).map((each) => [each.id, each.position])).toEqual([
      [draft.id, 0],
      [first.id, 1],
      [second.id, 2],
    ]);
    expect(await idsIn(cookie, category.id)).toEqual([draft.id, first.id, second.id]);
    expect((await order([first.id, second.id])).status).toBe(409);
    expect((await order([first.id, second.id, elsewhere.id])).status).toBe(409);
    expect((await getJson<KbArticle>(cookie, `/kb/articles/${elsewhere.id}`)).position).toBe(5);
  });

  it("puts a new article last, and one moved from another category too, while an edit keeps its place", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const category = await addKbCategory(workspaceId);
    const other = await addKbCategory(workspaceId, { name: "Other", position: 1 });
    const first = await addKbArticle(workspaceId, category.id, { position: 0 });
    const second = await addKbArticle(workspaceId, category.id, { position: 1 });
    const moved = await addKbArticle(workspaceId, other.id, { position: 0 });
    const input = (title: string) => ({ categoryId: category.id, title, body: "Text", status: "published" });

    const created = (await (await saveArticle(cookie, input("New"))).json()) as KbArticle;
    await saveArticle(cookie, { ...input("Moved"), id: moved.id });
    await saveArticle(cookie, { ...input("Edited"), id: first.id });
    expect(await idsIn(cookie, category.id)).toEqual([first.id, second.id, created.id, moved.id]);
  });
});

describe("changing categories", () => {
  const category = (name: string) => ({ name, description: "", icon: "book" });

  it("adds a category at the end, private on a help centre that never saved its settings", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const start = await addKbCategory(workspaceId, { name: "Start" });

    const response = await callApi("/kb/categories", jsonRequest("POST", { name: "Billing & refunds", description: "Plans.", icon: "cart" }, cookie));
    expect(response.status).toBe(201);
    const created = (await response.json()) as KbCategory;
    expect(created).toMatchObject({ name: "Billing & refunds", slug: "billing-refunds", icon: "cart", articleCount: 0 });

    const categories = await getJson<KbCategory[]>(cookie, "/kb/categories");
    expect(categories.map((each) => each.id)).toEqual([start.id, created.id]);
    const settings = await getJson<{ publicCategoryIds: string[] }>(cookie, "/settings/help-centre");
    expect(settings.publicCategoryIds).toEqual([start.id]);
    expect((await callApi("/kb/categories", jsonRequest("POST", category("start"), cookie))).status).toBe(409);
  });

  it("renames one, its slug following the name, and refuses another category's name", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const billing = await addKbCategory(workspaceId, { name: "Billing" });
    await addKbCategory(workspaceId, { name: "Guides" });

    const response = await callApi(`/kb/categories/${billing.id}`, jsonRequest("PUT", { name: "Plans", description: "Prices.", icon: "key" }, cookie));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ id: billing.id, name: "Plans", slug: "plans", description: "Prices.", icon: "key" });
    expect((await callApi(`/kb/categories/${billing.id}`, jsonRequest("PUT", category("guides"), cookie))).status).toBe(409);
  });

  it("reorders them, refusing an order that leaves one out", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const first = await addKbCategory(workspaceId, { name: "First", position: 0 });
    const second = await addKbCategory(workspaceId, { name: "Second", position: 1 });

    const response = await callApi("/kb/categories/order", jsonRequest("PUT", { categoryIds: [second.id, first.id] }, cookie));
    expect(response.status).toBe(200);
    expect(((await response.json()) as KbCategory[]).map((each) => each.id)).toEqual([second.id, first.id]);
    expect((await callApi("/kb/categories/order", jsonRequest("PUT", { categoryIds: [first.id] }, cookie))).status).toBe(409);
  });

  it("deletes only an empty category, an article in Trash counting, and takes it off the help centre", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const kept = await addKbCategory(workspaceId, { name: "Kept", position: 0 });
    const empty = await addKbCategory(workspaceId, { name: "Empty", position: 1 });
    const withTrash = await addKbCategory(workspaceId, { name: "With Trash", position: 2 });
    await addKbArticle(workspaceId, withTrash.id, { trashed: true });
    const publicIds = [kept.id, empty.id];
    const helpCentre = { enabled: true, title: "Help", intro: "", publicCategoryIds: publicIds, contactUs: true };
    expect((await callApi("/settings/help-centre", jsonRequest("PUT", helpCentre, cookie))).status).toBe(200);

    expect((await callApi(`/kb/categories/${withTrash.id}`, jsonRequest("DELETE", {}, cookie))).status).toBe(409);
    expect((await callApi(`/kb/categories/${empty.id}`, jsonRequest("DELETE", {}, cookie))).status).toBe(204);
    expect((await getJson<KbCategory[]>(cookie, "/kb/categories")).map((each) => each.name)).toEqual(["Kept", "With Trash"]);
    expect((await getJson<{ publicCategoryIds: string[] }>(cookie, "/settings/help-centre")).publicCategoryIds).toEqual([kept.id]);
  });

  it("needs editKnowledgeBase", async () => {
    const { workspaceId, cookie } = await signedInWorkspace("agent");
    const existing = await addKbCategory(workspaceId);
    expect((await callApi("/kb/categories", jsonRequest("POST", category("Mine"), cookie))).status).toBe(403);
    expect((await callApi(`/kb/categories/${existing.id}`, jsonRequest("PUT", category("Mine"), cookie))).status).toBe(403);
    expect((await callApi(`/kb/categories/${existing.id}`, jsonRequest("DELETE", {}, cookie))).status).toBe(403);
  });
});

describe("knowledge base workspace isolation", () => {
  it("never lists, opens or changes another workspace's articles, or saves into its categories", async () => {
    const theirs = await addWorkspace("Another company");
    const theirCategory = await addKbCategory(theirs);
    const theirArticle = await addKbArticle(theirs, theirCategory.id);
    const { workspaceId, cookie } = await signedInWorkspace();
    const ourCategory = await addKbCategory(workspaceId);

    expect(await getJson<KbArticle[]>(cookie, "/kb/articles")).toEqual([]);
    expect((await getJson<KbCategory[]>(cookie, "/kb/categories")).map((category) => category.id)).toEqual([ourCategory.id]);
    expect((await callApi(`/kb/articles/${theirArticle.id}`, withCookie(cookie))).status).toBe(404);
    expect((await saveArticle(cookie, { id: theirArticle.id, categoryId: ourCategory.id, title: "Mine now", body: "x", status: "draft" })).status).toBe(404);
    expect((await saveArticle(cookie, { categoryId: theirCategory.id, title: "In theirs", body: "x", status: "draft" })).status).toBe(404);
  });
});
