import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { InboundEmailSetup, Mailbox } from "../src/shared/types";
import { mailboxes } from "../src/worker/db/schema";
import { getSenderDomain, verifySenderDomain } from "../src/worker/domain/mailboxes";
import { getInboundAddressPlan, setInboundAddressPlan } from "../src/worker/extensions";
import { newId } from "../src/worker/lib/ids";
import { addMailbox, memberFor } from "./support/email-world";
import { addAgent, addWorkspace, callApi, db, jsonRequest, signInAs, withCookie } from "./support/world";

const ACCOUNT_ENV = { ...env, POSTMARK_ACCOUNT_TOKEN: "test-account-token" };

const openPlan = getInboundAddressPlan();

afterEach(() => {
  vi.restoreAllMocks();
  setInboundAddressPlan(openPlan);
});

async function signedInAdmin() {
  const workspaceId = await addWorkspace("Lumen Plugins");
  const admin = await addAgent(workspaceId, { roleId: "admin" });
  const cookie = await signInAs(admin);
  return { workspaceId, admin, cookie };
}

/** A support address no other test uses, so inbound addresses don't collide across the run. */
function uniqueSupportAddress(): string {
  return `${newId("help")}@lumenplugins.com`;
}

async function create(cookie: string, body: unknown): Promise<Response> {
  return callApi("/mailboxes", jsonRequest("POST", body, cookie));
}

const POSTMARK_DOMAIN = {
  ID: 7,
  Name: "lumenplugins.com",
  DKIMVerified: false,
  DKIMHost: "",
  DKIMTextValue: "",
  DKIMPendingHost: "2026pm._domainkey.lumenplugins.com",
  DKIMPendingTextValue: "k=rsa;p=ABC",
  ReturnPathDomain: "pm-bounces.lumenplugins.com",
  ReturnPathDomainCNAMEValue: "pm.mtasv.net",
  ReturnPathDomainVerified: false,
};

describe("mailboxes", () => {
  it("are created with an inbound address on the install's domain, a number added when it's taken", async () => {
    const { cookie } = await signedInAdmin();
    const supportAddress = uniqueSupportAddress();
    const localPart = supportAddress.split("@")[0];
    const first = await create(cookie, { name: "Support", supportAddress });
    expect(first.status).toBe(201);
    const mailbox = (await first.json()) as Mailbox;
    expect(mailbox).toMatchObject({
      name: "Support",
      supportAddress,
      forwardingAddress: `${localPart}@inbound.example.com`,
      forwardingVerified: false,
      outboundStatus: "not_configured",
    });

    const other = await signedInAdmin();
    const second = (await (await create(other.cookie, { name: "Support", supportAddress })).json()) as Mailbox;
    expect(second.forwardingAddress).toBe(`${localPart}-2@inbound.example.com`);

    const list = (await (await callApi("/mailboxes", withCookie(cookie))).json()) as Mailbox[];
    expect(list.map((box) => box.id)).toEqual([mailbox.id]);
  });

  it("refuse a support address the workspace already has, and a request that isn't valid", async () => {
    const { cookie } = await signedInAdmin();
    const supportAddress = uniqueSupportAddress();
    await create(cookie, { name: "Support", supportAddress });
    const again = await create(cookie, { name: "Help", supportAddress: supportAddress.toUpperCase() });
    expect(again.status).toBe(409);
    expect(((await again.json()) as { message: string }).message).toBe(`The Support mailbox already uses ${supportAddress.toUpperCase()}.`);
    expect((await create(cookie, { name: " ", supportAddress: uniqueSupportAddress() })).status).toBe(400);
    expect((await create(cookie, { name: "Help", supportAddress: "not an address" })).status).toBe(400);
  });

  it("can be listed by every member but only added by those who manage settings", async () => {
    const { workspaceId } = await signedInAdmin();
    const agentCookie = await signInAs(await addAgent(workspaceId));
    expect((await callApi("/mailboxes", withCookie(agentCookie))).status).toBe(200);
    expect((await create(agentCookie, { name: "Support", supportAddress: uniqueSupportAddress() })).status).toBe(403);
    expect((await callApi("/mailboxes/inbound-setup", withCookie(agentCookie))).status).toBe(403);
    expect((await callApi("/mailboxes")).status).toBe(401);
  });

  it("show the inbound domain's set-up, which a host can take over", async () => {
    const { cookie } = await signedInAdmin();
    const setup = (await (await callApi("/mailboxes/inbound-setup", withCookie(cookie))).json()) as InboundEmailSetup;
    expect(setup).toEqual({ domain: "inbound.example.com", managed: false });

    setInboundAddressPlan({
      setup: () => ({ domain: "inbound.elegantsupport.ai", managed: true }),
      localPart: (workspace, _supportAddress, attempt) => `${workspace.id.slice(-6)}-try${attempt}`,
    });
    const managed = (await (await callApi("/mailboxes/inbound-setup", withCookie(cookie))).json()) as InboundEmailSetup;
    expect(managed).toEqual({ domain: "inbound.elegantsupport.ai", managed: true });
    const first = (await (await create(cookie, { name: "Support", supportAddress: uniqueSupportAddress() })).json()) as Mailbox;
    const second = (await (await create(cookie, { name: "Sales", supportAddress: uniqueSupportAddress() })).json()) as Mailbox;
    expect(first.forwardingAddress).toMatch(/-try1@inbound\.elegantsupport\.ai$/);
    // The plan's first name is taken by then, so it's asked for another.
    expect(second.forwardingAddress).toMatch(/-try2@inbound\.elegantsupport\.ai$/);
  });
});

describe("sender domain", () => {
  it("is null without a Postmark account token", async () => {
    const { workspaceId, cookie } = await signedInAdmin();
    const mailbox = await addMailbox(workspaceId);
    const response = await callApi(`/mailboxes/${mailbox.mailboxId}/sender-domain`, withCookie(cookie));
    expect(response.status).toBe(200);
    expect(await response.json()).toBeNull();
    const verify = await callApi(`/mailboxes/${mailbox.mailboxId}/sender-domain/verify`, jsonRequest("POST", {}, cookie));
    expect(verify.status).toBe(409);
  });

  it("shows Postmark's DKIM and Return-Path records, and checking them updates the mailbox", async () => {
    const { workspaceId, admin } = await signedInAdmin();
    const mailbox = await addMailbox(workspaceId);
    const member = await memberFor(admin);
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    fetchSpy.mockResolvedValueOnce(Response.json({ TotalCount: 1, Domains: [{ ID: 7, Name: "acme.test" }] }));
    fetchSpy.mockResolvedValueOnce(Response.json({ ...POSTMARK_DOMAIN, Name: "acme.test" }));
    const domain = await getSenderDomain(ACCOUNT_ENV, db, member, mailbox.mailboxId);
    expect(domain).toEqual({
      domain: "acme.test",
      records: [
        { purpose: "dkim", type: "TXT", host: "2026pm._domainkey.lumenplugins.com", value: "k=rsa;p=ABC", verified: false },
        { purpose: "returnPath", type: "CNAME", host: "pm-bounces.lumenplugins.com", value: "pm.mtasv.net", verified: false },
      ],
    });
    expect(new Headers(fetchSpy.mock.calls[0][1]?.headers).get("X-Postmark-Account-Token")).toBe("test-account-token");

    const verified = {
      ...POSTMARK_DOMAIN,
      Name: "acme.test",
      DKIMVerified: true,
      DKIMHost: "2026pm._domainkey.acme.test",
      DKIMTextValue: "k=rsa;p=ABC",
      ReturnPathDomainVerified: true,
    };
    fetchSpy.mockResolvedValueOnce(Response.json({ TotalCount: 1, Domains: [{ ID: 7, Name: "acme.test" }] }));
    fetchSpy.mockResolvedValueOnce(Response.json(POSTMARK_DOMAIN));
    fetchSpy.mockResolvedValueOnce(Response.json(verified));
    fetchSpy.mockResolvedValueOnce(Response.json(verified));
    const checked = await verifySenderDomain(ACCOUNT_ENV, db, member, mailbox.mailboxId);
    expect(checked.records.every((record) => record.verified)).toBe(true);
    const [row] = await db.select().from(mailboxes).where(eq(mailboxes.id, mailbox.mailboxId));
    expect(row.outboundStatus).toBe("verified");
  });

  it("is a 404 for another workspace's mailbox", async () => {
    const theirs = await addMailbox(await addWorkspace());
    const { cookie } = await signedInAdmin();
    expect((await callApi(`/mailboxes/${theirs.mailboxId}/sender-domain`, withCookie(cookie))).status).toBe(404);
  });
});
