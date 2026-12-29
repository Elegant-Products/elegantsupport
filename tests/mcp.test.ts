import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { ApiKey, McpConnection, McpConsentDecision, Message, Ticket } from "../src/shared/types";
import { agents, kbArticles, mcpConnectionWorkspaces } from "../src/worker/db/schema";
import { workspaceWithAdmin } from "./support/automation-world";
import { signedInAs } from "./support/inbox-world";
import { addKbArticle, addKbCategory } from "./support/knowledge-base-world";
import {
  APP_ORIGIN,
  callTool,
  callWorker,
  connectApp,
  decide,
  exchangeCode,
  MCP_URL,
  mcpCall,
  readConsent,
  refresh,
  registerApp,
  startSignIn,
  toolNames,
} from "./support/mcp-world";
import { addAgent, addTag, addTicket, callApi, db, jsonRequest, signInAs, withCookie } from "./support/world";

function sameOrigin(cookie: string): RequestInit {
  return { method: "DELETE", headers: { Cookie: cookie, "Sec-Fetch-Site": "same-origin" } };
}

describe("MCP sign-in", () => {
  it("points an app without a token at the sign-in, and publishes where it is", async () => {
    const challenge = await callWorker("/mcp", { method: "POST", body: "{}" });
    expect(challenge.status).toBe(401);
    expect(challenge.headers.get("WWW-Authenticate")).toContain(`resource_metadata="${APP_ORIGIN}/.well-known/oauth-protected-resource/mcp"`);

    const resource = await (await callWorker("/.well-known/oauth-protected-resource/mcp")).json();
    expect(resource).toMatchObject({ resource: MCP_URL, authorization_servers: [APP_ORIGIN] });
    const server = await (await callWorker("/.well-known/oauth-authorization-server")).json();
    expect(server).toMatchObject({
      issuer: APP_ORIGIN,
      authorization_endpoint: `${APP_ORIGIN}/oauth/authorize`,
      token_endpoint: `${APP_ORIGIN}/oauth/token`,
      registration_endpoint: `${APP_ORIGIN}/oauth/register`,
    });
  });

  it("connects an app: register, the connect page, Allow, tokens, then tools as the agent", async () => {
    const { workspaceId, me, cookie } = await signedInAs("admin");
    const ticketId = await addTicket(workspaceId, { subject: "Refund for order 88" });

    const started = await startSignIn(await registerApp("Claude"));
    const shown = await readConsent(cookie, started.connectQuery);
    expect(shown.consent).toMatchObject({ clientName: "Claude", clientDomain: null, redirectHost: "client.example.com", redirectIsLoopback: false });

    const allowed = await decide("allow", shown);
    expect(allowed.status).toBe(200);
    const { redirectTo } = (await allowed.json()) as McpConsentDecision;
    const redirect = new URL(redirectTo);
    expect(redirect.searchParams.get("state")).toBe("state-123");
    expect(redirect.searchParams.get("iss")).toBe(APP_ORIGIN);

    const tokens = await exchangeCode(started, redirectTo);
    const initialize = await mcpCall(tokens.access_token, "initialize", {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });
    expect(await initialize.json()).toMatchObject({ result: { protocolVersion: "2025-11-25", serverInfo: { name: "Elegant Support" } } });

    const listed = await callTool(tokens.access_token, "list_conversations", { view: "all" });
    expect(listed.isError).toBe(false);
    expect(listed.value).toMatchObject({ total: 1, conversations: [{ id: ticketId, subject: "Refund for order 88" }] });

    const note = await callTool(tokens.access_token, "add_message", { conversationId: ticketId, kind: "note", body: "Checked the order." });
    expect(note.value).toMatchObject({ kind: "note", authorId: me.agentId, body: "Checked the order." });

    const connections = (await (await callApi("/mcp/connections", withCookie(cookie))).json()) as McpConnection[];
    expect(connections).toHaveLength(1);
    expect(connections[0]).toMatchObject({ clientName: "Claude", agentName: me.name });
    expect(connections[0].lastUsedAt).not.toBeNull();
  });

  it("sends Cancel back to the app as access_denied, and connects nothing", async () => {
    const { cookie } = await signedInAs("admin");
    const started = await startSignIn(await registerApp());
    const denied = await decide("deny", await readConsent(cookie, started.connectQuery));
    const { redirectTo } = (await denied.json()) as McpConsentDecision;
    expect(new URL(redirectTo).searchParams.get("error")).toBe("access_denied");
    expect(await (await callApi("/mcp/connections", withCookie(cookie))).json()).toEqual([]);
  });

  it("lets a handle work once, and only in the browser that opened the page", async () => {
    const { cookie } = await signedInAs("admin");
    const started = await startSignIn(await registerApp());
    const shown = await readConsent(cookie, started.connectQuery);

    const otherBrowser = await decide("allow", { ...shown, cookies: cookie });
    expect(otherBrowser.status).toBe(400);
    expect((await decide("allow", shown)).status).toBe(200);
    expect((await decide("allow", shown)).status).toBe(400);
  });

  it("refuses a connect request that isn't valid, on the page", async () => {
    const { cookie } = await signedInAs("admin");
    const response = await callApi(`/mcp/consent?request=${encodeURIComponent("response_type=code&client_id=nobody")}`, withCookie(cookie));
    expect(response.status).toBe(400);
  });

  it("needs a signed-in session to connect or list apps, not an API key", async () => {
    const { adminCookie } = await workspaceWithAdmin();
    const created = await callApi("/api-keys", jsonRequest("POST", { name: "Script" }, adminCookie));
    const { secret } = (await created.json()) as { apiKey: ApiKey; secret: string };
    const withKey = { headers: { Authorization: `Bearer ${secret}` } };
    expect((await callApi("/mcp/connections", withKey)).status).toBe(403);
    expect((await callApi("/mcp/consent?request=a", withKey)).status).toBe(403);
  });

  it("refuses a revoked connection at once, and its refresh token too", async () => {
    const { cookie } = await signedInAs("admin");
    const tokens = await connectApp(cookie);
    expect((await mcpCall(tokens.access_token, "tools/list")).status).toBe(200);

    const [connection] = (await (await callApi("/mcp/connections", withCookie(cookie))).json()) as McpConnection[];
    expect((await callApi(`/mcp/connections/${connection.id}`, sameOrigin(cookie))).status).toBe(204);

    const refused = await mcpCall(tokens.access_token, "tools/list");
    expect(refused.status).toBe(401);
    expect(refused.headers.get("WWW-Authenticate")).toContain('error="invalid_token"');
    expect((await refresh(tokens.clientId, tokens.refresh_token)).status).toBe(400);
  });

  it("refuses an app whose agent left the workspace", async () => {
    const { me, cookie } = await signedInAs("admin");
    const tokens = await connectApp(cookie);
    await db.update(agents).set({ trashedAt: new Date().toISOString() }).where(eq(agents.id, me.agentId));
    expect((await mcpCall(tokens.access_token, "tools/list")).status).toBe(401);
  });

  it("replaces an app's earlier connection when it connects again", async () => {
    const { cookie } = await signedInAs("admin");
    const clientId = await registerApp("Codex");
    for (let round = 0; round < 2; round += 1) {
      const started = await startSignIn(clientId);
      const allowed = await decide("allow", await readConsent(cookie, started.connectQuery));
      expect(allowed.status).toBe(200);
    }
    expect(await (await callApi("/mcp/connections", withCookie(cookie))).json()).toHaveLength(1);
  });

  it("lists and disconnects everyone's apps for admins, and only their own for agents", async () => {
    const { workspaceId, adminCookie, agentCookie } = await workspaceWithAdmin();
    await connectApp(adminCookie, "Claude");
    await connectApp(agentCookie, "Codex");

    const adminSees = (await (await callApi("/mcp/connections", withCookie(adminCookie))).json()) as McpConnection[];
    const agentSees = (await (await callApi("/mcp/connections", withCookie(agentCookie))).json()) as McpConnection[];
    expect(adminSees).toHaveLength(2);
    expect(agentSees.map((connection) => connection.clientName)).toEqual(["Codex"]);

    const adminsApp = adminSees.find((connection) => connection.clientName === "Claude")!;
    expect((await callApi(`/mcp/connections/${adminsApp.id}`, sameOrigin(agentCookie))).status).toBe(404);
    const rows = await db.select().from(mcpConnectionWorkspaces).where(eq(mcpConnectionWorkspaces.workspaceId, workspaceId));
    expect(rows).toHaveLength(2);
  });

  it("answers the MCP server's address from APP_URL", async () => {
    const { cookie } = await signedInAs();
    expect(await (await callApi("/mcp/server-url", withCookie(cookie))).json()).toEqual({ url: MCP_URL });
  });
});

describe("MCP with an API key", () => {
  it("works for headless agents, and stops when the key is revoked", async () => {
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    const ticketId = await addTicket(workspaceId);
    const created = await callApi("/api-keys", jsonRequest("POST", { name: "Agent" }, adminCookie));
    const { apiKey, secret } = (await created.json()) as { apiKey: ApiKey; secret: string };

    const read = await callTool(secret, "get_conversation", { conversationId: ticketId });
    expect((read.value as unknown as Ticket).messages).toHaveLength(1);

    await callApi(`/api-keys/${apiKey.id}`, sameOrigin(adminCookie));
    expect((await mcpCall(secret, "tools/list")).status).toBe(401);
  });
});

describe("MCP tools", () => {
  it("only reach the caller's own workspace", async () => {
    const mine = await signedInAs("admin");
    const theirs = await signedInAs("admin");
    const myTicket = await addTicket(mine.workspaceId);
    const theirTicket = await addTicket(theirs.workspaceId, { subject: "Their secret" });
    const theirCategory = await addKbCategory(theirs.workspaceId);
    const theirArticle = await addKbArticle(theirs.workspaceId, theirCategory.id, { title: "Their article", status: "draft" });
    const { access_token: token } = await connectApp(mine.cookie);

    const listed = await callTool(token, "list_conversations");
    expect(listed.value).toMatchObject({ total: 1, conversations: [{ id: myTicket }] });
    expect((await callTool(token, "search_conversations", { query: "secret" })).value).toMatchObject({ total: 0 });
    expect((await callTool(token, "get_conversation", { conversationId: theirTicket })).isError).toBe(true);
    expect((await callTool(token, "add_message", { conversationId: theirTicket, kind: "note", body: "Hi" })).isError).toBe(true);
    expect((await callTool(token, "update_conversation", { conversationId: theirTicket, status: "closed" })).isError).toBe(true);
    expect((await callTool(token, "trash_conversation", { conversationId: theirTicket })).isError).toBe(true);
    expect((await callTool(token, "get_article", { articleId: theirArticle.id })).isError).toBe(true);
    expect((await callTool(token, "search_knowledge_base", { query: "their" })).value).toEqual({ articles: [] });
    const draftInTheirCategory = await callTool(token, "save_draft_article", { categoryId: theirCategory.id, title: "Mine", body: "Text" });
    expect(draftInTheirCategory.isError).toBe(true);
  });

  it("follow the agent's role", async () => {
    const { workspaceId, cookie } = await signedInAs("writers");
    const ticketId = await addTicket(workspaceId);
    const { access_token: token } = await connectApp(cookie);

    expect(await toolNames(token)).toEqual([
      "list_workspaces",
      "search_knowledge_base",
      "list_articles",
      "get_article",
      "save_draft_article",
      "publish_article",
      "update_published_article",
      "create_kb_category",
      "update_kb_category",
      "reorder_kb_categories",
      "reorder_kb_articles",
      "delete_kb_category",
      "get_workspace_reference",
      "list_automation_rules",
      "move_to_trash",
      "get_workspace_settings",
    ]);
    const refused = await callTool(token, "get_conversation", { conversationId: ticketId });
    expect(refused).toMatchObject({ isError: true, text: "Your role doesn't allow this. Ask an admin if you need it." });
    const reference = await callTool(token, "get_workspace_reference");
    expect(reference.value).toMatchObject({ tags: [] });
  });

  it("change status, assignee and tags through the inbox's own rules", async () => {
    const { workspaceId, cookie } = await signedInAs("agent");
    const teammate = await addAgent(workspaceId);
    const tagId = await addTag(workspaceId);
    const ticketId = await addTicket(workspaceId);
    const { access_token: token } = await connectApp(cookie);

    const changed = await callTool(token, "update_conversation", {
      conversationId: ticketId,
      status: "pending",
      assignee: { kind: "agent", agentId: teammate.agentId },
      tagIds: [tagId],
    });
    expect(changed.value).toMatchObject({ status: "pending", assignee: { kind: "agent", agentId: teammate.agentId }, tagIds: [tagId] });
    const nothing = await callTool(token, "update_conversation", { conversationId: ticketId });
    expect(nothing.isError).toBe(true);
    const badArguments = await callTool(token, "update_conversation", { conversationId: ticketId, status: "done" });
    expect(badArguments.isError).toBe(true);
    expect(badArguments.text).toContain("status");
  });

  it("move a conversation to Trash only for roles that may delete tickets", async () => {
    const admin = await signedInAs("admin");
    const ticketId = await addTicket(admin.workspaceId);
    const { access_token: adminToken } = await connectApp(admin.cookie);

    const trashed = await callTool(adminToken, "trash_conversation", { conversationId: ticketId });
    expect(trashed.value).toMatchObject({ id: ticketId });
    expect((trashed.value as { trashedAt: string | null }).trashedAt).not.toBeNull();
    expect((await callTool(adminToken, "list_conversations")).value).toMatchObject({ total: 0 });

    const agent = await signedInAs("agent");
    const agentTicket = await addTicket(agent.workspaceId);
    const { access_token: agentToken } = await connectApp(agent.cookie);
    expect(await toolNames(agentToken)).not.toContain("trash_conversation");
    const refused = await callTool(agentToken, "trash_conversation", { conversationId: agentTicket });
    expect(refused).toMatchObject({ isError: true, text: "Your role doesn't allow this. Ask an admin if you need it." });
  });

  it("create a category that drafts can go in, with a unique name and slug", async () => {
    const { workspaceId, cookie } = await signedInAs("admin");
    await addKbCategory(workspaceId, { name: "Billing" });
    const { access_token: token } = await connectApp(cookie);

    const created = await callTool(token, "create_kb_category", { name: "Billing & refunds", description: "Plans and invoices.", icon: "cart" });
    expect(created.value).toMatchObject({ name: "Billing & refunds", slug: "billing-refunds", icon: "cart", articleCount: 0 });
    const categoryId = (created.value as { id: string }).id;
    const draft = await callTool(token, "save_draft_article", { categoryId, title: "Refunds", body: "Within 14 days." });
    expect(draft.value).toMatchObject({ categoryId, status: "draft" });

    const duplicate = await callTool(token, "create_kb_category", { name: "billing", description: "", icon: "book" });
    expect(duplicate).toMatchObject({ isError: true });
    const badIcon = await callTool(token, "create_kb_category", { name: "Guides", description: "", icon: "star" });
    expect(badIcon.isError).toBe(true);
  });

  it("rename, reorder and delete categories through the knowledge base's own rules", async () => {
    const { workspaceId, cookie } = await signedInAs("admin");
    const billing = await addKbCategory(workspaceId, { name: "Billing", position: 0 });
    const guides = await addKbCategory(workspaceId, { name: "Guides", position: 1 });
    const install = await addKbArticle(workspaceId, guides.id, { position: 0 });
    const activate = await addKbArticle(workspaceId, guides.id, { position: 1 });
    const { access_token: token } = await connectApp(cookie);

    const renamed = await callTool(token, "update_kb_category", { categoryId: billing.id, name: "Plans", description: "Prices.", icon: "cart" });
    expect(renamed.value).toMatchObject({ id: billing.id, name: "Plans", slug: "plans" });

    const reordered = await callTool(token, "reorder_kb_categories", { categoryIds: [guides.id, billing.id] });
    expect((reordered.value as { categories: Array<{ id: string }> }).categories.map((each) => each.id)).toEqual([guides.id, billing.id]);
    expect((await callTool(token, "reorder_kb_categories", { categoryIds: [guides.id] })).isError).toBe(true);

    const articleOrder = await callTool(token, "reorder_kb_articles", { categoryId: guides.id, articleIds: [activate.id, install.id] });
    expect((articleOrder.value as { articles: Array<{ id: string }> }).articles.map((each) => each.id)).toEqual([activate.id, install.id]);

    expect((await callTool(token, "delete_kb_category", { categoryId: guides.id })).isError).toBe(true);
    expect((await callTool(token, "delete_kb_category", { categoryId: billing.id })).value).toEqual({ deleted: billing.id });
  });

  it("draft articles, and leave published ones alone", async () => {
    const { workspaceId, cookie } = await signedInAs("admin");
    const category = await addKbCategory(workspaceId);
    const published = await addKbArticle(workspaceId, category.id, { title: "Install the plugin", body: "Upload the zip file." });
    const { access_token: token } = await connectApp(cookie);

    const found = await callTool(token, "search_knowledge_base", { query: "ZIP" });
    expect(found.value).toMatchObject({ articles: [{ id: published.id, title: "Install the plugin" }] });

    const draft = await callTool(token, "save_draft_article", { categoryId: category.id, title: "Refunds", body: "We refund within 30 days." });
    expect(draft.value).toMatchObject({ title: "Refunds", status: "draft" });
    const draftId = (draft.value as { id: string }).id;
    const updated = await callTool(token, "save_draft_article", { articleId: draftId, categoryId: category.id, title: "Refunds", body: "Within 14 days." });
    expect(updated.value).toMatchObject({ id: draftId, body: "Within 14 days.", status: "draft" });

    const refused = await callTool(token, "save_draft_article", { articleId: published.id, categoryId: category.id, title: "Changed", body: "Changed" });
    expect(refused.isError).toBe(true);
    const row = await db.query.kbArticles.findFirst({ where: eq(kbArticles.id, published.id) });
    expect(row?.title).toBe("Install the plugin");
  });

  it("publish a draft as it was saved, and refuse an empty, published, trashed or foreign one", async () => {
    const { workspaceId, cookie } = await signedInAs("admin");
    const other = await signedInAs("admin");
    const category = await addKbCategory(workspaceId);
    const theirCategory = await addKbCategory(other.workspaceId);
    const draft = await addKbArticle(workspaceId, category.id, { title: "Refunds", body: "Within 14 days.", status: "draft" });
    const empty = await addKbArticle(workspaceId, category.id, { title: "Empty", body: " ", status: "draft" });
    const trashed = await addKbArticle(workspaceId, category.id, { title: "Old", body: "Old text.", status: "draft" });
    const theirs = await addKbArticle(other.workspaceId, theirCategory.id, { title: "Theirs", status: "draft" });
    const { access_token: token } = await connectApp(cookie);
    await callTool(token, "move_to_trash", { kind: "article", id: trashed.id });

    expect((await callTool(token, "publish_article", { articleId: draft.id })).value).toMatchObject({ id: draft.id, status: "published" });
    expect((await callTool(token, "get_article", { articleId: draft.id })).value).toMatchObject({
      title: "Refunds",
      body: "Within 14 days.",
      status: "published",
    });
    for (const refusedId of [draft.id, empty.id, trashed.id, theirs.id]) {
      expect((await callTool(token, "publish_article", { articleId: refusedId })).isError).toBe(true);
    }
  });

  it("change a published article, only the fields named, and refuse a draft, a trashed or a foreign one", async () => {
    const { workspaceId, cookie } = await signedInAs("admin");
    const other = await signedInAs("admin");
    const category = await addKbCategory(workspaceId);
    const theirCategory = await addKbCategory(other.workspaceId);
    const published = await addKbArticle(workspaceId, category.id, { title: "Refunds", body: "Within 30 days." });
    const draft = await addKbArticle(workspaceId, category.id, { title: "Draft", status: "draft" });
    const trashed = await addKbArticle(workspaceId, category.id, { title: "Old" });
    await db.update(kbArticles).set({ trashedAt: new Date().toISOString() }).where(eq(kbArticles.id, trashed.id));
    const theirs = await addKbArticle(other.workspaceId, theirCategory.id, { title: "Theirs" });
    const { access_token: token } = await connectApp(cookie);

    const changed = await callTool(token, "update_published_article", { articleId: published.id, body: "Within 14 days." });
    expect(changed.value).toMatchObject({ id: published.id, title: "Refunds", categoryId: category.id, body: "Within 14 days.", status: "published" });

    expect((await callTool(token, "update_published_article", { articleId: published.id, body: " " })).isError).toBe(true);
    for (const refusedId of [draft.id, trashed.id, theirs.id]) {
      expect((await callTool(token, "update_published_article", { articleId: refusedId, body: "Changed" })).isError).toBe(true);
    }
    expect((await callTool(token, "get_article", { articleId: published.id })).value).toMatchObject({ body: "Within 14 days." });
  });

  it("find customers and send replies", async () => {
    const { workspaceId, cookie } = await signedInAs("agent");
    const ticketId = await addTicket(workspaceId);
    const { access_token: token } = await connectApp(cookie);

    const customers = await callTool(token, "find_customer", { query: "marco" });
    expect(customers.value).toMatchObject({ total: 1, customers: [{ name: "Marco Rossi" }] });
    const reply = await callTool(token, "add_message", { conversationId: ticketId, kind: "reply", body: "Thanks, **fixed**." });
    expect((reply.value as unknown as Message).kind).toBe("reply");
  });

  it("draft a reply only the connected teammate sees, and clear it once it's sent", async () => {
    const { workspaceId, cookie } = await signedInAs("agent");
    const ticketId = await addTicket(workspaceId);
    const { access_token: token } = await connectApp(cookie);
    const draftTicketIds = async (as: string) => (await callApi("/inbox/drafts", withCookie(as))).json();
    const readDraft = async () => (await callApi(`/tickets/${ticketId}/draft`, withCookie(cookie))).json();

    const before = (await callTool(token, "get_conversation", { conversationId: ticketId })).value as unknown as Ticket;
    await callTool(token, "save_reply_draft", { conversationId: ticketId, body: "First try" });
    await callTool(token, "save_reply_draft", { conversationId: ticketId, body: "You can have the **refund**." });
    expect(await readDraft()).toMatchObject({ kind: "reply", body: "You can have the **refund**." });

    // Nothing joined the thread, so nothing went to the customer.
    const after = (await callTool(token, "get_conversation", { conversationId: ticketId })).value;
    expect(after).toMatchObject({ messageCount: before.messageCount, draft: { body: "You can have the **refund**." } });

    const teammate = await addAgent(workspaceId, { roleId: "agent" });
    const teammateCookie = await signInAs(teammate);
    const theirs = await callApi(`/tickets/${ticketId}/draft`, withCookie(teammateCookie));
    expect(await theirs.json()).toBeNull();
    expect(await draftTicketIds(cookie)).toEqual([ticketId]);
    expect(await draftTicketIds(teammateCookie)).toEqual([]);

    // A note leaves the reply's draft; sending the reply removes it.
    await callTool(token, "add_message", { conversationId: ticketId, kind: "note", body: "Checked." });
    expect(await readDraft()).toMatchObject({ kind: "reply" });
    await callTool(token, "add_message", { conversationId: ticketId, kind: "reply", body: "Done." });
    expect(await readDraft()).toBeNull();
    expect(await draftTicketIds(cookie)).toEqual([]);

    await callTool(token, "save_reply_draft", { conversationId: ticketId, body: "Again" });
    await callTool(token, "save_reply_draft", { conversationId: ticketId, body: "" });
    expect(await readDraft()).toBeNull();

    const elsewhere = await signedInAs("agent");
    const theirTicket = await addTicket(elsewhere.workspaceId);
    expect((await callTool(token, "save_reply_draft", { conversationId: theirTicket, body: "Hi" })).isError).toBe(true);
  });

  it("answer an unknown tool as a protocol error", async () => {
    const { cookie } = await signedInAs("agent");
    const { access_token: token } = await connectApp(cookie);
    const response = await mcpCall(token, "tools/call", { name: "delete_everything", arguments: {} });
    expect(await response.json()).toMatchObject({ error: { code: -32602 } });
  });
});

describe("MCP workspace setup", () => {
  it("creates tags, saved replies and a rule that uses them, and moves them to Trash", async () => {
    const { cookie } = await signedInAs("admin");
    const { access_token: token } = await connectApp(cookie);

    const tag = await callTool(token, "create_tag", { name: "Billing", color: "amber" });
    const tagId = (tag.value as { id: string }).id;
    const reply = await callTool(token, "save_saved_reply", { name: "Refunds", body: "We refund within 14 days." });
    const savedReplyId = (reply.value as { id: string }).id;
    const changed = await callTool(token, "save_saved_reply", { savedReplyId, name: "Refunds", body: "Within 30 days." });
    expect(changed.value).toMatchObject({ id: savedReplyId, body: "Within 30 days." });
    expect((await callTool(token, "list_saved_replies")).value).toMatchObject({ savedReplies: [{ id: savedReplyId }] });

    const rule = await callTool(token, "save_automation_rule", {
      name: "Tag invoices",
      enabled: false,
      trigger: "conversation_created",
      conditions: [{ kind: "subjectContains", text: "invoice" }],
      actions: [{ kind: "addTag", tagId }],
    });
    const ruleId = (rule.value as { id: string }).id;
    expect((await callTool(token, "reorder_automation_rules", { ruleIds: [ruleId] })).value).toMatchObject({ rules: [{ id: ruleId, enabled: false }] });

    for (const [kind, id] of [
      ["automationRule", ruleId],
      ["savedReply", savedReplyId],
      ["tag", tagId],
    ]) {
      expect((await callTool(token, "move_to_trash", { kind, id })).value).toEqual({ movedToTrash: id });
    }
    expect((await callTool(token, "list_automation_rules")).value).toEqual({ rules: [] });
    expect((await callTool(token, "list_saved_replies")).value).toEqual({ savedReplies: [] });
    expect((await callTool(token, "get_workspace_reference")).value).toMatchObject({ tags: [] });
  });

  it("changes only the settings a call names", async () => {
    const { workspaceId, cookie } = await signedInAs("admin");
    const category = await addKbCategory(workspaceId);
    const { access_token: token } = await connectApp(cookie);
    const before = (await callTool(token, "get_workspace_settings")).value as Record<string, Record<string, unknown>>;

    await callTool(token, "update_workspace", { brandColor: "#1d4ed8" });
    await callTool(token, "update_business_hours", { days: { saturday: [{ start: "10:00", end: "14:00" }] } });
    await callTool(token, "update_auto_close", { days: 14 });
    await callTool(token, "update_satisfaction_settings", { delayHours: 4 });
    await callTool(token, "update_help_centre_settings", { title: "Our help", publicCategoryIds: [category.id] });
    await callTool(token, "update_widget_settings", { welcomeMessage: "Hello" });
    await callTool(token, "update_ai_settings", { dailyCallLimit: 50 });

    const after = (await callTool(token, "get_workspace_settings")).value;
    const hoursBefore = before.businessHours as { days: Record<string, unknown> };
    expect(after).toEqual({
      workspace: { ...before.workspace, brandColor: "#1d4ed8" },
      businessHours: { ...hoursBefore, days: { ...hoursBefore.days, saturday: [{ start: "10:00", end: "14:00" }] } },
      autoClose: { ...before.autoClose, days: 14 },
      satisfaction: { ...before.satisfaction, delayHours: 4 },
      helpCentre: { ...before.helpCentre, title: "Our help", publicCategoryIds: [category.id] },
      widget: { ...before.widget, welcomeMessage: "Hello" },
      ai: { ...before.ai, dailyCallLimit: 50 },
      setup: before.setup,
    });
    expect((await callTool(token, "update_widget_settings", {})).isError).toBe(true);
    expect((await callTool(token, "update_auto_close", { days: 0 })).isError).toBe(true);
  });

  it("keeps settings, rules and other people's records from roles and workspaces that may not touch them", async () => {
    const agent = await signedInAs("agent");
    const admin = await signedInAs("admin");
    const theirTag = await addTag(admin.workspaceId);
    const ownTag = await addTag(agent.workspaceId);
    const { access_token: agentToken } = await connectApp(agent.cookie);
    const { access_token: adminToken } = await connectApp(admin.cookie);

    const names = await toolNames(agentToken);
    for (const name of await toolNames(adminToken)) {
      if (name.startsWith("update_") && name !== "update_conversation" && name !== "update_kb_category") {
        expect(names).not.toContain(name);
      }
    }
    expect((await callTool(agentToken, "update_widget_settings", { enabled: false })).isError).toBe(true);
    expect((await callTool(agentToken, "move_to_trash", { kind: "tag", id: ownTag })).isError).toBe(true);
    expect((await callTool(adminToken, "move_to_trash", { kind: "tag", id: ownTag })).isError).toBe(true);
    expect((await callTool(adminToken, "move_to_trash", { kind: "tag", id: theirTag })).isError).toBe(false);
  });

  it("lists articles without their bodies, and trashes drafts but not published ones", async () => {
    const { workspaceId, cookie } = await signedInAs("admin");
    const category = await addKbCategory(workspaceId);
    const published = await addKbArticle(workspaceId, category.id, { title: "Live" });
    const draft = await addKbArticle(workspaceId, category.id, { title: "Draft", status: "draft" });
    const { access_token: token } = await connectApp(cookie);

    expect((await callTool(token, "list_articles")).value).toMatchObject({ total: 2, shown: 2 });
    const drafts = await callTool(token, "list_articles", { categoryId: category.id, status: "draft" });
    expect(drafts.value).toMatchObject({ total: 1, articles: [{ id: draft.id, title: "Draft" }] });
    expect(drafts.text).not.toContain('"body"');

    expect((await callTool(token, "move_to_trash", { kind: "article", id: published.id })).isError).toBe(true);
    expect((await callTool(token, "move_to_trash", { kind: "article", id: draft.id })).isError).toBe(false);
    expect((await callTool(token, "list_articles")).value).toMatchObject({ total: 1, articles: [{ id: published.id }] });
  });

  it("changes a conversation's priority and snooze", async () => {
    const { workspaceId, cookie } = await signedInAs("agent");
    const ticketId = await addTicket(workspaceId);
    const { access_token: token } = await connectApp(cookie);
    const snoozedUntil = new Date(Date.now() + 86_400_000).toISOString();
    const changed = await callTool(token, "update_conversation", { conversationId: ticketId, priority: "high", snoozedUntil });
    expect(changed.value).toMatchObject({ priority: "high", snoozedUntil });
  });
});

describe("MCP protocol", () => {
  it("serves a modern client that states its version and mirrors the method into headers", async () => {
    const { adminCookie } = await workspaceWithAdmin();
    const created = await callApi("/api-keys", jsonRequest("POST", { name: "Agent" }, adminCookie));
    const { secret } = (await created.json()) as { secret: string };
    const headers = { Authorization: `Bearer ${secret}`, "Content-Type": "application/json", "MCP-Protocol-Version": "2026-07-28" };

    const discover = await callWorker("/mcp", {
      method: "POST",
      headers: { ...headers, "Mcp-Method": "server/discover" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "server/discover" }),
    });
    expect(await discover.json()).toMatchObject({ result: { resultType: "complete", supportedVersions: ["2026-07-28", "2025-11-25"] } });

    const mismatch = await callWorker("/mcp", {
      method: "POST",
      headers: { ...headers, "Mcp-Method": "tools/list" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "server/discover" }),
    });
    expect(mismatch.status).toBe(400);

    const unsupported = await callWorker("/mcp", {
      method: "POST",
      headers: { ...headers, "MCP-Protocol-Version": "2024-01-01" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/list" }),
    });
    expect(await unsupported.json()).toMatchObject({ error: { code: -32022 } });
  });
});
