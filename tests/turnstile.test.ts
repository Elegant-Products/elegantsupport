import { exports } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { StoredWidgetSettings, WidgetConfig, WidgetContactMessage } from "../src/shared/types";
import { customers, tickets, widgetChatSessions } from "../src/worker/db/schema";
import { writeSettingsDocument } from "../src/worker/domain/workspace-settings";
import { getHelpCentreHosting, setHelpCentreHosting, type HelpCentreHosting } from "../src/worker/extensions";
import { addHelpCentreWorkspace, callHelpCentre, postForm } from "./support/knowledge-base-world";
import { stubSiteverify, SITE_KEY, TOKEN, turnTurnstileOff, turnTurnstileOn } from "./support/turnstile-world";
import { addWidget, callWidget, SITE } from "./support/widget-world";
import { addAgent, addWorkspace, callApi, db } from "./support/world";

const INSTALL = "https://helpdesk.example.com";
/** A help centre a host serves on its customer's own domain (setHelpCentreHosting). */
const HOSTED_HELP_CENTRE = "https://help.lumen-support.com";

/**
 * Cloudflare Turnstile on the public forms: the widget's contact form, starting a
 * widget chat, and the help centre's Contact us. Siteverify is always stubbed.
 */

const NOT_HUMAN = "We couldn't confirm you're human. Try again.";
let addressesUsed = 0;

/** A new IP address for each form, so the per-address rate limits never get in the way. */
function freshIp(): string {
  addressesUsed += 1;
  return `198.51.100.${addressesUsed}`;
}

beforeEach(() => {
  turnTurnstileOn();
});

const openHosting = getHelpCentreHosting();

afterEach(() => {
  turnTurnstileOff();
  vi.restoreAllMocks();
  setHelpCentreHosting(openHosting);
});

/** A host that serves this workspace's help centre on HOSTED_HELP_CENTRE, and every other one at /help on the install. */
function hostHelpCentreOnOwnDomain(workspaceId: string): void {
  const hosting: HelpCentreHosting = {
    helpCentreFor: openHosting.helpCentreFor,
    addressOf: async (_db, id, appOrigin) => {
      if (id === workspaceId) {
        return `${HOSTED_HELP_CENTRE}/help`;
      }
      return `${appOrigin}/help`;
    },
  };
  setHelpCentreHosting(hosting);
}

/** The pages the frame's Content-Security-Policy lets hold it. */
function frameAncestorsOf(response: Response): string | null {
  const policy = response.headers.get("Content-Security-Policy") ?? "";
  for (const directive of policy.split("; ")) {
    if (directive.startsWith("frame-ancestors ")) {
      return directive.slice("frame-ancestors ".length);
    }
  }
  return null;
}

/** A workspace whose widget has spam protection on (unless changed), with a teammate online for chats. */
async function protectedWidget(changes: Partial<StoredWidgetSettings> = {}) {
  const workspaceId = await addWorkspace("Lumen Plugins");
  await addAgent(workspaceId);
  const embedKey = await addWidget(workspaceId, { spamProtection: true, ...changes });
  return { workspaceId, embedKey };
}

function contactMessage(embedKey: string, turnstileToken: string | null): WidgetContactMessage {
  return {
    embedKey,
    name: "Marco Rossi",
    email: "marco@example.com",
    subject: "",
    message: "My licence won't activate.",
    website: "",
    turnstileToken,
    visitorToken: null,
  };
}

function sendContactForm(embedKey: string, turnstileToken: string | null, ip = freshIp()): Promise<Response> {
  return callWidget("/widget/conversations", "POST", contactMessage(embedKey, turnstileToken), { ip });
}

function startChat(embedKey: string, turnstileToken: string | null, ip = freshIp()): Promise<Response> {
  return callWidget("/widget/chats", "POST", contactMessage(embedKey, turnstileToken), { ip });
}

async function ticketsIn(workspaceId: string) {
  return db.select().from(tickets).where(eq(tickets.workspaceId, workspaceId));
}

async function messageOf(response: Response): Promise<string> {
  return ((await response.json()) as { message: string }).message;
}

async function spamProtectionInConfig(embedKey: string): Promise<boolean> {
  const response = await callWidget(`/widget/config?key=${embedKey}`, "GET", undefined);
  return ((await response.json()) as WidgetConfig).settings.spamProtection;
}

describe("Turnstile switched off", () => {
  it("is off without the install's keys: the config says so, there's no frame, and the forms need no token", async () => {
    turnTurnstileOff();
    const calls = stubSiteverify("pass");
    const { workspaceId, embedKey } = await protectedWidget();

    expect(await spamProtectionInConfig(embedKey)).toBe(false);
    expect((await callApi(`/widget/turnstile-frame?key=${embedKey}&origin=${encodeURIComponent(SITE)}`)).status).toBe(404);
    expect((await sendContactForm(embedKey, null)).status).toBe(200);
    expect((await startChat(embedKey, null)).status).toBe(201);
    expect(await ticketsIn(workspaceId)).toHaveLength(2);
    expect(calls).toHaveLength(0);
  });

  it("stays off for a widget whose spam protection is off, even with the keys", async () => {
    const calls = stubSiteverify("pass");
    const { embedKey } = await protectedWidget({ spamProtection: false });

    expect(await spamProtectionInConfig(embedKey)).toBe(false);
    expect((await sendContactForm(embedKey, null)).status).toBe(200);
    expect((await startChat(embedKey, null)).status).toBe(201);
    expect(calls).toHaveLength(0);
  });

  it("is on in the config with the keys and the widget's spam protection both on", async () => {
    const { embedKey } = await protectedWidget();
    expect(await spamProtectionInConfig(embedKey)).toBe(true);
  });
});

describe("the widget's contact form with Turnstile", () => {
  it("creates the conversation when Siteverify accepts the token, sending the secret, the token and the IP address", async () => {
    const calls = stubSiteverify("pass");
    const { workspaceId, embedKey } = await protectedWidget();

    const ip = freshIp();
    expect((await sendContactForm(embedKey, TOKEN, ip)).status).toBe(200);
    expect(await ticketsIn(workspaceId)).toHaveLength(1);
    expect(calls).toEqual([{ secret: "1x0000000000000000000000000000000AA", response: TOKEN, remoteip: ip, hasTimeout: true }]);
  });

  it("refuses a token Siteverify turns down, creating nothing", async () => {
    stubSiteverify("fail");
    const { workspaceId, embedKey } = await protectedWidget();

    const response = await sendContactForm(embedKey, TOKEN);
    expect(response.status).toBe(403);
    expect(await messageOf(response)).toBe(NOT_HUMAN);
    expect(await ticketsIn(workspaceId)).toHaveLength(0);
  });

  it("refuses a form without a token, without asking Siteverify", async () => {
    const calls = stubSiteverify("pass");
    const { workspaceId, embedKey } = await protectedWidget();

    const response = await sendContactForm(embedKey, null);
    expect(response.status).toBe(403);
    expect(await messageOf(response)).toBe(NOT_HUMAN);
    expect(calls).toHaveLength(0);
    expect(await ticketsIn(workspaceId)).toHaveLength(0);
  });

  it("fails closed when Siteverify doesn't answer in time", async () => {
    stubSiteverify("timeout");
    const { workspaceId, embedKey } = await protectedWidget();

    const response = await sendContactForm(embedKey, TOKEN);
    expect(response.status).toBe(403);
    expect(await messageOf(response)).toBe(NOT_HUMAN);
    expect(await ticketsIn(workspaceId)).toHaveLength(0);
  });

  it("checks the fields first, so a form with a mistake doesn't spend the token", async () => {
    const calls = stubSiteverify("pass");
    const { embedKey } = await protectedWidget();

    const response = await callWidget("/widget/conversations", "POST", { ...contactMessage(embedKey, TOKEN), email: "marco@" }, { ip: freshIp() });
    expect(response.status).toBe(400);
    expect(calls).toHaveLength(0);
  });
});

describe("starting a widget chat with Turnstile", () => {
  async function sessionsFor(workspaceId: string) {
    return db.select().from(widgetChatSessions).where(eq(widgetChatSessions.workspaceId, workspaceId));
  }

  it("starts the chat when Siteverify accepts the token", async () => {
    const calls = stubSiteverify("pass");
    const { workspaceId, embedKey } = await protectedWidget();

    const ip = freshIp();
    expect((await startChat(embedKey, TOKEN, ip)).status).toBe(201);
    expect(await sessionsFor(workspaceId)).toHaveLength(1);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ response: TOKEN, remoteip: ip });
  });

  it("refuses a token Siteverify turns down, starting nothing", async () => {
    stubSiteverify("fail");
    const { workspaceId, embedKey } = await protectedWidget();

    const response = await startChat(embedKey, TOKEN);
    expect(response.status).toBe(403);
    expect(await messageOf(response)).toBe(NOT_HUMAN);
    expect(await sessionsFor(workspaceId)).toHaveLength(0);
    expect(await ticketsIn(workspaceId)).toHaveLength(0);
  });

  it("fails closed when Siteverify doesn't answer in time", async () => {
    stubSiteverify("timeout");
    const { workspaceId, embedKey } = await protectedWidget();

    const response = await startChat(embedKey, TOKEN);
    expect(response.status).toBe(403);
    expect(await messageOf(response)).toBe(NOT_HUMAN);
    expect(await sessionsFor(workspaceId)).toHaveLength(0);
  });
});

describe("the spam check's frame", () => {
  function frame(embedKey: string, origin: string): Promise<Response> {
    return callApi(`/widget/turnstile-frame?key=${embedKey}&origin=${encodeURIComponent(origin)}`);
  }

  it("runs Turnstile with the site key and posts tokens only to the page it names, which alone may frame it", async () => {
    const { embedKey } = await protectedWidget();
    const response = await frame(embedKey, SITE);
    expect(response.status).toBe(200);
    expect(frameAncestorsOf(response)).toBe(`${SITE} ${INSTALL}`);
    expect(response.headers.get("Content-Security-Policy")).toContain("script-src 'nonce-");
    const html = await response.text();
    expect(html).toContain(`sitekey: "${SITE_KEY}"`);
    expect(html).toContain(`appearance: "interaction-only"`);
    expect(html).toContain(`window.parent.postMessage({ kind: "elegantsupport:turnstile", token: token, visible: visible, errorCode: errorCode }, "${SITE}")`);
    expect(html).toContain("https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileLoad");
  });

  it("logs why the check before it failed, and refuses anything that isn't a code", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { embedKey } = await protectedWidget();
    const path = `/widget/turnstile-frame?key=${embedKey}&origin=${encodeURIComponent(SITE)}`;
    expect((await callApi(`${path}&after=300030`)).status).toBe(200);
    expect(warn).toHaveBeenCalledWith("Turnstile failed in the browser", expect.objectContaining({ errorCode: "300030", embedKey }));
    expect((await callApi(`${path}&after=${encodeURIComponent("<b>hi</b>")}`)).status).toBe(400);
  });

  it("refuses a page that isn't one of the widget's websites, or isn't an origin", async () => {
    const { embedKey } = await protectedWidget();
    expect((await frame(embedKey, "https://copycat.example")).status).toBe(403);
    expect((await frame(embedKey, `${SITE}/pricing`)).status).toBe(400);
    expect((await frame(embedKey, "javascript:alert(1)")).status).toBe(400);
  });

  it("isn't there while the widget's spam protection is off", async () => {
    const { embedKey } = await protectedWidget({ spamProtection: false });
    expect((await frame(embedKey, SITE)).status).toBe(404);
  });

  it("answers for the help centre on the install's own address, which alone may frame it", async () => {
    const { embedKey } = await protectedWidget();
    const response = await frame(embedKey, INSTALL);
    expect(response.status).toBe(200);
    expect(frameAncestorsOf(response)).toBe(INSTALL);
    expect(await response.text()).toContain(`token: token, visible: visible, errorCode: errorCode }, "${INSTALL}")`);
  });

  it("answers for a help centre a host serves on another hostname, posting only to it", async () => {
    const { workspaceId, embedKey } = await protectedWidget();
    hostHelpCentreOnOwnDomain(workspaceId);

    const response = await frame(embedKey, HOSTED_HELP_CENTRE);
    expect(response.status).toBe(200);
    expect(frameAncestorsOf(response)).toBe(`${HOSTED_HELP_CENTRE} ${INSTALL}`);
    expect(await response.text()).toContain(`token: token, visible: visible, errorCode: errorCode }, "${HOSTED_HELP_CENTRE}")`);
  });

  it("refuses another workspace's help centre, and a page that's neither a help centre nor an allowed website", async () => {
    const { workspaceId } = await protectedWidget();
    hostHelpCentreOnOwnDomain(workspaceId);
    const other = await protectedWidget();

    expect((await frame(other.embedKey, HOSTED_HELP_CENTRE)).status).toBe(403);
    expect((await frame(other.embedKey, "https://help.copycat.example")).status).toBe(403);
  });

  it("answers while the widget is turned off, since Contact us follows its spam protection either way", async () => {
    const { workspaceId, embedKey } = await protectedWidget({ enabled: false });
    hostHelpCentreOnOwnDomain(workspaceId);
    expect((await frame(embedKey, HOSTED_HELP_CENTRE)).status).toBe(200);
  });
});

describe("the help centre's Contact us with Turnstile", () => {
  let helpWorkspaceId = "";
  let helpEmbedKey = "";

  // The open app serves the oldest workspace's help centre: this one, dated 1970.
  beforeAll(async () => {
    helpWorkspaceId = await addHelpCentreWorkspace();
    const helpCentre = { enabled: true, title: "Lumen Help Centre", intro: "", publicCategoryIds: [], contactUs: true };
    await writeSettingsDocument(db, helpWorkspaceId, "helpCentre", helpCentre, new Date());
    helpEmbedKey = await addWidget(helpWorkspaceId, { spamProtection: true, nameField: "optional", subjectField: "hidden" });
  });

  /** The spam check's frame address on a Contact us page, as the page's script reads it. */
  function frameUrlIn(html: string): string | null {
    const found = /data-frame-url="([^"]+)"/.exec(html);
    if (!found) {
      return null;
    }
    return found[1].replaceAll("&amp;", "&");
  }

  function expectedFrameUrl(pageOrigin: string): string {
    return `${INSTALL}/api/widget/turnstile-frame?key=${helpEmbedKey}&origin=${encodeURIComponent(pageOrigin)}`;
  }

  function sendForm(email: string, token: string | null, ip = freshIp()): Promise<Response> {
    const fields: Record<string, string> = { name: "Ana", email, message: "My licence key won't activate.", website: "" };
    if (token) {
      fields["cf-turnstile-response"] = token;
    }
    const init = postForm(fields);
    return callHelpCentre("/contact", { ...init, headers: { ...(init.headers as Record<string, string>), "CF-Connecting-IP": ip } });
  }

  async function ticketsFrom(email: string) {
    const customer = await db.query.customers.findFirst({ where: eq(customers.email, email) });
    if (!customer) {
      return [];
    }
    return db.select().from(tickets).where(eq(tickets.customerId, customer.id));
  }

  it("shows the install's spam-check frame for the page's origin while it's on, never Turnstile itself, and nothing while it's off", async () => {
    const on = await (await callHelpCentre("/contact")).text();
    expect(frameUrlIn(on)).toBe(expectedFrameUrl(INSTALL));
    expect(on).toContain('data-message-kind="elegantsupport:turnstile"');
    expect(on).toContain('<input type="hidden" name="cf-turnstile-response" value=""/>');
    expect(on).toContain("/help-centre/spam-check.js");
    expect(on).not.toContain('cf-turnstile"');
    expect(on).not.toContain(SITE_KEY);
    expect(on).not.toContain("challenges.cloudflare.com");

    turnTurnstileOff();
    const off = await (await callHelpCentre("/contact")).text();
    expect(off).not.toContain("data-spam-check");
    expect(off).not.toContain("cf-turnstile-response");
  });

  it("on a host's custom domain, shows a frame that answers for that domain alone", async () => {
    hostHelpCentreOnOwnDomain(helpWorkspaceId);
    const page = await exports.default.fetch(new Request(`${HOSTED_HELP_CENTRE}/help/contact`));
    const frameUrl = frameUrlIn(await page.text());
    expect(frameUrl).toBe(expectedFrameUrl(HOSTED_HELP_CENTRE));

    const frame = await exports.default.fetch(new Request(frameUrl ?? ""));
    expect(frame.status).toBe(200);
    expect(frameAncestorsOf(frame)).toBe(`${HOSTED_HELP_CENTRE} ${INSTALL}`);
  });

  it("creates the ticket when Siteverify accepts the token", async () => {
    const calls = stubSiteverify("pass");
    const email = `reader-${crypto.randomUUID()}@example.com`;
    const ip = freshIp();
    const response = await sendForm(email, TOKEN, ip);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("We got your message");
    expect(await ticketsFrom(email)).toHaveLength(1);
    expect(calls[0]).toMatchObject({ response: TOKEN, remoteip: ip });
  });

  it("shows the form again with the message when Siteverify turns the token down, or there's none", async () => {
    stubSiteverify("fail");
    const email = `reader-${crypto.randomUUID()}@example.com`;
    const refused = await sendForm(email, TOKEN);
    expect(refused.status).toBe(403);
    const html = await refused.text();
    expect(html).toContain("We couldn&#39;t confirm you&#39;re human. Try again.");
    expect(html).toContain(">My licence key won&#39;t activate.</textarea>");
    expect((await sendForm(email, null)).status).toBe(403);
    expect(await ticketsFrom(email)).toHaveLength(0);
  });

  it("refuses a form without a token (as without JavaScript) without asking Siteverify, and shows a fresh check", async () => {
    const calls = stubSiteverify("pass");
    const email = `reader-${crypto.randomUUID()}@example.com`;
    const refused = await sendForm(email, null);
    expect(refused.status).toBe(403);
    expect(frameUrlIn(await refused.text())).toBe(expectedFrameUrl(INSTALL));
    expect(calls).toHaveLength(0);
    expect(await ticketsFrom(email)).toHaveLength(0);
  });

  it("fails closed when Siteverify doesn't answer in time", async () => {
    stubSiteverify("timeout");
    const email = `reader-${crypto.randomUUID()}@example.com`;
    expect((await sendForm(email, TOKEN)).status).toBe(403);
    expect(await ticketsFrom(email)).toHaveLength(0);
  });

  it("needs no token while it's off", async () => {
    turnTurnstileOff();
    const calls = stubSiteverify("pass");
    const email = `reader-${crypto.randomUUID()}@example.com`;
    expect((await sendForm(email, null)).status).toBe(200);
    expect(await ticketsFrom(email)).toHaveLength(1);
    expect(calls).toHaveLength(0);
  });
});
