import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { AiSettings, HelpCentreSettings, WidgetSettings } from "../src/shared/types";
import { apiKeyContext, readAiSettings } from "../src/worker/domain/ai-settings";
import { decryptSecret } from "../src/worker/lib/secret-box";
import { addKbCategory } from "./support/knowledge-base-world";
import { addAgent, addWorkspace, callApi, db, jsonRequest, signInAs, withCookie } from "./support/world";

async function signedInWorkspace(roleId = "admin") {
  const workspaceId = await addWorkspace("Lumen Plugins");
  const me = await addAgent(workspaceId, { roleId });
  const cookie = await signInAs(me);
  return { workspaceId, me, cookie };
}

async function getJson<Result>(cookie: string, path: string): Promise<Result> {
  const response = await callApi(path, withCookie(cookie));
  expect(response.status).toBe(200);
  return (await response.json()) as Result;
}

function put(cookie: string, path: string, body: unknown): Promise<Response> {
  return callApi(path, jsonRequest("PUT", body, cookie));
}

const helpCentreInput = { enabled: true, title: "Lumen Help Centre", intro: "Guides and answers.", publicCategoryIds: [] as string[], contactUs: true };

describe("help centre settings", () => {
  it("start on, named after the workspace, with every category public, at /help on this address", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const start = await addKbCategory(workspaceId, { position: 0 });
    const billing = await addKbCategory(workspaceId, { position: 1 });
    const settings = await getJson<HelpCentreSettings>(cookie, "/settings/help-centre");
    expect(settings).toEqual({
      enabled: true,
      title: "Lumen Plugins",
      intro: "",
      publicCategoryIds: [start.id, billing.id],
      contactUs: true,
      url: "https://helpdesk.example.com/help",
    });
  });

  it("save everything but the address, trimmed", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const start = await addKbCategory(workspaceId);
    const response = await put(cookie, "/settings/help-centre", {
      ...helpCentreInput,
      title: "  Help  ",
      publicCategoryIds: [start.id, start.id],
      url: "https://elsewhere.example.com",
    });
    expect(response.status).toBe(200);
    const saved = (await response.json()) as HelpCentreSettings;
    expect(saved).toMatchObject({ title: "Help", publicCategoryIds: [start.id], url: "https://helpdesk.example.com/help" });
    expect(await getJson<HelpCentreSettings>(cookie, "/settings/help-centre")).toEqual(saved);
  });

  it("refuse an empty title", async () => {
    const { cookie } = await signedInWorkspace();
    expect((await put(cookie, "/settings/help-centre", { ...helpCentreInput, title: "  " })).status).toBe(400);
  });

  it("need manageSettings to save", async () => {
    const { cookie } = await signedInWorkspace("agent");
    expect((await callApi("/settings/help-centre", withCookie(cookie))).status).toBe(200);
    expect((await put(cookie, "/settings/help-centre", helpCentreInput)).status).toBe(403);
  });
});

const widgetInput = {
  enabled: true,
  allowedDomains: ["LumenPlugins.com", "docs.lumenplugins.com", "lumenplugins.com"],
  layout: "simple",
  position: "left",
  launcherLabel: "Help",
  welcomeMessage: "Hi! Ask a question.",
  articleSuggestions: true,
  aiAnswers: false,
  nameField: "required",
  subjectField: "hidden",
  attachments: true,
  spamProtection: true,
  liveChat: true,
  aiFirstResponder: false,
};

describe("widget settings", () => {
  it("make an embed key on the first read that saving never changes", async () => {
    const { cookie } = await signedInWorkspace();
    const first = await getJson<WidgetSettings>(cookie, "/settings/widget");
    expect(first.embedKey).toMatch(/^wk_/);
    expect(first.scriptUrl).toBe("https://helpdesk.example.com/widget.js");
    expect(first.allowedDomains).toEqual([]);
    const response = await put(cookie, "/settings/widget", { ...widgetInput, embedKey: "wk_mine" });
    expect(response.status).toBe(200);
    const saved = (await response.json()) as WidgetSettings;
    expect(saved.embedKey).toBe(first.embedKey);
    expect(saved.allowedDomains).toEqual(["lumenplugins.com", "docs.lumenplugins.com"]);
    expect(saved.layout).toBe("simple");
    expect(saved.position).toBe("left");
    expect(await getJson<WidgetSettings>(cookie, "/settings/widget")).toEqual(saved);
  });

  it("change only the fields sent, so an old copy of the page never undoes a newer save", async () => {
    const { cookie } = await signedInWorkspace();
    await put(cookie, "/settings/widget", { allowedDomains: ["lumenplugins.com"], welcomeMessage: "Hi there" });
    const response = await put(cookie, "/settings/widget", { position: "left" });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ allowedDomains: ["lumenplugins.com"], welcomeMessage: "Hi there", position: "left" });

    await put(cookie, "/settings/help-centre", { title: "Lumen Help", intro: "Ask us" });
    expect(await (await put(cookie, "/settings/help-centre", { contactUs: false })).json()).toMatchObject({
      title: "Lumen Help",
      intro: "Ask us",
      contactUs: false,
    });
    await put(cookie, "/settings/satisfaction", { question: "How was it?" });
    expect(await (await put(cookie, "/settings/satisfaction", { delayHours: 4 })).json()).toMatchObject({ question: "How was it?", delayHours: 4 });
    await put(cookie, "/settings/business-hours", { timezone: "Europe/London" });
    expect(await (await put(cookie, "/settings/business-hours", { days: { monday: [] } })).json()).toMatchObject({
      timezone: "Europe/London",
      days: { monday: [], tuesday: [{ start: "09:00", end: "17:00" }] },
    });
    await put(cookie, "/settings/auto-close", { days: 30 });
    expect(await (await put(cookie, "/settings/auto-close", { enabled: true })).json()).toEqual({ enabled: true, days: 30 });
    await put(cookie, "/settings/ai", { ...aiInput, apiKey: "sk-ant-secret-1234" });
    expect(await (await put(cookie, "/settings/ai", { dailyCallLimit: 50 })).json()).toMatchObject({ enabled: true, keyHint: "1234", dailyCallLimit: 50 });
  });

  it("refuse a site that isn't a website address, and a launcher label that's too long", async () => {
    const { cookie } = await signedInWorkspace();
    expect((await put(cookie, "/settings/widget", { ...widgetInput, allowedDomains: ["https://lumenplugins.com/pricing"] })).status).toBe(400);
    expect((await put(cookie, "/settings/widget", { ...widgetInput, allowedDomains: ["localhost"] })).status).toBe(400);
    expect((await put(cookie, "/settings/widget", { ...widgetInput, launcherLabel: "x".repeat(25) })).status).toBe(400);
  });

  it("need manageSettings to save", async () => {
    const { cookie } = await signedInWorkspace("agent");
    expect((await put(cookie, "/settings/widget", widgetInput)).status).toBe(403);
  });
});

const aiInput = {
  enabled: true,
  provider: "anthropic",
  model: "claude-sonnet-5-5",
  mode: "draft_only",
  useKnowledgeBase: true,
  handoffMessage: "",
  dailyCallLimit: 200,
  removeApiKey: false,
};

describe("AI settings", () => {
  it("start off with no key", async () => {
    const { cookie } = await signedInWorkspace();
    const settings = await getJson<AiSettings>(cookie, "/settings/ai");
    expect(settings).toMatchObject({ enabled: false, keyHint: null, dailyCallLimit: 200 });
  });

  it("store the key encrypted, bound to the workspace, and only ever return its last four characters", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const response = await put(cookie, "/settings/ai", { ...aiInput, apiKey: "sk-ant-secret-1234" });
    expect(response.status).toBe(200);
    const saved = (await response.json()) as AiSettings & { apiKey?: string; encryptedApiKey?: string };
    expect(saved.keyHint).toBe("1234");
    expect(saved.apiKey).toBeUndefined();
    expect(saved.encryptedApiKey).toBeUndefined();

    const stored = await readAiSettings(db, workspaceId);
    expect(stored.encryptedApiKey).not.toContain("sk-ant");
    const encrypted = stored.encryptedApiKey ?? "";
    expect(await decryptSecret(env.SETTINGS_ENCRYPTION_KEY, encrypted, apiKeyContext(workspaceId))).toBe("sk-ant-secret-1234");
    await expect(decryptSecret(env.SETTINGS_ENCRYPTION_KEY, encrypted, apiKeyContext("ws_other"))).rejects.toThrow();
  });

  it("keep the key when it isn't sent again, and drop it when the provider changes", async () => {
    const { cookie } = await signedInWorkspace();
    await put(cookie, "/settings/ai", { ...aiInput, apiKey: "sk-ant-secret-1234" });
    const kept = (await (await put(cookie, "/settings/ai", { ...aiInput, model: "claude-opus-5-5" })).json()) as AiSettings;
    expect(kept.keyHint).toBe("1234");
    const switched = await put(cookie, "/settings/ai", { ...aiInput, enabled: false, provider: "openai" });
    expect(((await switched.json()) as AiSettings).keyHint).toBeNull();
  });

  it("delete the saved key when asked to remove it", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    await put(cookie, "/settings/ai", { ...aiInput, apiKey: "sk-ant-secret-1234" });
    const removed = await put(cookie, "/settings/ai", { ...aiInput, enabled: false, removeApiKey: true });
    expect(((await removed.json()) as AiSettings).keyHint).toBeNull();
    expect((await readAiSettings(db, workspaceId)).encryptedApiKey).toBeNull();
  });

  it("refuse turning it on without a key, and resolving without a handoff message", async () => {
    const { cookie } = await signedInWorkspace();
    expect((await put(cookie, "/settings/ai", aiInput)).status).toBe(422);
    expect((await put(cookie, "/settings/ai", { ...aiInput, apiKey: "sk-1234", mode: "resolve_simple" })).status).toBe(422);
    expect((await put(cookie, "/settings/ai", { ...aiInput, model: " " })).status).toBe(400);
  });

  it("need manageSettings to save", async () => {
    const { cookie } = await signedInWorkspace("agent");
    expect((await put(cookie, "/settings/ai", { ...aiInput, apiKey: "sk-1234" })).status).toBe(403);
  });
});

describe("settings workspace isolation", () => {
  it("never shows or changes another workspace's settings, or makes its categories public", async () => {
    const theirs = await addWorkspace("Another company");
    const theirCategory = await addKbCategory(theirs);
    const theirAdmin = await addAgent(theirs, { roleId: "admin" });
    const theirCookie = await signInAs(theirAdmin);
    await put(theirCookie, "/settings/ai", { ...aiInput, apiKey: "sk-theirs-9999" });
    const theirWidget = await getJson<WidgetSettings>(theirCookie, "/settings/widget");

    const { cookie } = await signedInWorkspace();
    expect((await getJson<AiSettings>(cookie, "/settings/ai")).keyHint).toBeNull();
    expect((await getJson<WidgetSettings>(cookie, "/settings/widget")).embedKey).not.toBe(theirWidget.embedKey);
    expect((await put(cookie, "/settings/help-centre", { ...helpCentreInput, publicCategoryIds: [theirCategory.id] })).status).toBe(404);
    expect((await getJson<HelpCentreSettings>(cookie, "/settings/help-centre")).publicCategoryIds).toEqual([]);
  });
});
