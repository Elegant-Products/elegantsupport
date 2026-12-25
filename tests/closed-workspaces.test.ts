import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { ApiKey, Id, Invite, WidgetChatSession } from "../src/shared/types";
import { jobs, workspaces } from "../src/worker/db/schema";
import { requestPasswordReset } from "../src/worker/domain/password-reset";
import { enqueueJob, runDueJobs } from "../src/worker/jobs/run-jobs";
import { addInvite } from "./support/account-links";
import { customerWrites, addMailbox, deliver, rawEmail, ticketsOf } from "./support/email-world";
import { addWidget, callWidget } from "./support/widget-world";
import { addAgent, addWorkspace, callApi, db, jsonRequest, PASSWORD, signInAs, withCookie } from "./support/world";

/** A closed workspace (db/open-workspaces.ts) looks deleted from outside, and is all there again once it opens. */

async function close(workspaceId: Id): Promise<void> {
  await db.update(workspaces).set({ closedAt: new Date().toISOString() }).where(eq(workspaces.id, workspaceId));
}

async function reopen(workspaceId: Id): Promise<void> {
  await db.update(workspaces).set({ closedAt: null }).where(eq(workspaces.id, workspaceId));
}

describe("a closed workspace", () => {
  it("refuses sessions, sign-in and API keys until it opens again", async () => {
    const workspaceId = await addWorkspace();
    const admin = await addAgent(workspaceId, { roleId: "admin" });
    const cookie = await signInAs(admin);
    const created = await callApi("/api-keys", jsonRequest("POST", { name: "Zapier" }, cookie));
    const { secret } = (await created.json()) as { apiKey: ApiKey; secret: string };
    const withKey = { headers: { Authorization: `Bearer ${secret}` } };
    const signIn = jsonRequest("POST", { email: admin.email, password: PASSWORD });

    await close(workspaceId);
    expect((await callApi("/workspace", withCookie(cookie))).status).toBe(401);
    expect((await callApi("/tickets?view=all", withKey)).status).toBe(401);
    expect((await callApi("/auth/sign-in", signIn)).status).toBe(403);

    await reopen(workspaceId);
    expect((await callApi("/workspace", withCookie(cookie))).status).toBe(200);
    expect((await callApi("/tickets?view=all", withKey)).status).toBe(200);
    expect((await callApi("/auth/sign-in", signIn)).status).toBe(200);
  });

  it("bounces email to its forwarding and support addresses", async () => {
    const workspaceId = await addWorkspace();
    const mailbox = await addMailbox(workspaceId);
    const toSupportAddress = rawEmail({ from: "marco@example.com", to: mailbox.supportAddress });
    const envelope = { from: "marco@example.com", to: mailbox.supportAddress };

    await close(workspaceId);
    expect((await customerWrites(mailbox, { from: "marco@example.com" })).rejectedWith).not.toBeNull();
    expect((await deliver(toSupportAddress, envelope)).rejectedWith).not.toBeNull();
    expect(await ticketsOf(workspaceId)).toHaveLength(0);

    await reopen(workspaceId);
    expect((await customerWrites(mailbox, { from: "marco@example.com" })).rejectedWith).toBeNull();
    expect(await ticketsOf(workspaceId)).toHaveLength(1);
  });

  it("turns off its widget, for new visitors and for chats already open", async () => {
    const workspaceId = await addWorkspace();
    await addAgent(workspaceId);
    const embedKey = await addWidget(workspaceId);
    const form = { name: "Marco", email: "marco@example.com", subject: "", message: "Checkout is broken.", website: "", turnstileToken: null };
    const start = { ...form, embedKey, visitorToken: null };
    const chat = (await (await callWidget("/widget/chats", "POST", start)).json()) as WidgetChatSession;
    const visitorToken = chat.visitorToken;
    expect((await callWidget("/widget/visitor/conversations", "GET", undefined, { token: visitorToken })).status).toBe(200);

    await close(workspaceId);
    expect((await callWidget("/widget/chats", "POST", start)).status).toBe(404);
    expect((await callWidget("/widget/chat/messages", "POST", { body: "Hello?" }, { token: chat.token })).status).toBe(401);
    expect((await callWidget("/widget/visitor/conversations", "GET", undefined, { token: visitorToken })).status).toBe(401);
  });

  it("keeps its jobs waiting, and runs them once it opens", async () => {
    const workspaceId = await addWorkspace();
    let runs = 0;
    const handlers = {
      "test.closed": async () => {
        runs += 1;
      },
    };
    const now = new Date();
    await enqueueJob(db, workspaceId, "test.closed", {}, now);

    await close(workspaceId);
    await runDueJobs(db, env, handlers, now);
    expect(runs).toBe(0);

    await reopen(workspaceId);
    await runDueJobs(db, env, handlers, now);
    expect(runs).toBe(1);
  });

  it("shows its invites as expired", async () => {
    const workspaceId = await addWorkspace();
    const admin = await addAgent(workspaceId, { roleId: "admin" });
    const { token } = await addInvite(workspaceId, { inviterAgentId: admin.agentId });
    await close(workspaceId);
    const invite = (await (await callApi(`/invites/${token}`)).json()) as Invite;
    expect(invite.status).toBe("expired");
  });

  it("leaves a password reset email to the person's next open workspace", async () => {
    const closedId = await addWorkspace();
    const openId = await addWorkspace();
    const person = await addAgent(closedId);
    await addInvite(openId, { inviterAgentId: person.agentId, existingUserId: person.userId });
    await close(closedId);
    await requestPasswordReset(env, db, person.email, new Date());
    expect(await db.select().from(jobs).where(eq(jobs.workspaceId, closedId))).toHaveLength(0);
    expect(await db.select().from(jobs).where(eq(jobs.workspaceId, openId))).toHaveLength(1);
  });
});
