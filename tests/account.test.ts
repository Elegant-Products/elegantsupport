import { and, eq } from "drizzle-orm";
import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { Agent, ApiKey, EmailChangeLink, Invite, PasswordResetLink, Profile } from "../src/shared/types";
import { verifyPassword } from "../src/worker/auth/passwords";
import { hashToken } from "../src/worker/auth/tokens";
import { agents, emailChanges, jobs, outbox, passwordResets, sessions, users } from "../src/worker/db/schema";
import { requestPasswordReset } from "../src/worker/domain/password-reset";
import { jobHandlers } from "../src/worker/jobs/handlers";
import { runDueJobs } from "../src/worker/jobs/run-jobs";
import { addEmailChange, addInvite, addResetLink } from "./support/account-links";
import { connectApp, mcpCall, refresh } from "./support/mcp-world";
import { addAgent, addWorkspace, callApi, db, jsonRequest, PASSWORD, sessionCookieFrom, signInAs, withCookie } from "./support/world";

const NEW_PASSWORD = "a-new-password-7";

async function signedIn() {
  const workspaceId = await addWorkspace();
  const me = await addAgent(workspaceId);
  const cookie = await signInAs(me);
  return { workspaceId, me, cookie };
}

async function messageOf(response: Response): Promise<string> {
  return ((await response.json()) as { message: string }).message;
}

async function userRow(userId: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  return user;
}

describe("profile", () => {
  it("saves the name, job title, photo and signature", async () => {
    const { cookie } = await signedIn();
    const patch = { name: " Sara Malik ", jobTitle: "Support lead", avatarUrl: "/api/files/avatar.png", signature: "Sara" };
    const response = await callApi("/me/profile", jsonRequest("PATCH", patch, cookie));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ name: "Sara Malik", jobTitle: "Support lead", avatarUrl: "/api/files/avatar.png", signature: "Sara" });
    const me = (await (await callApi("/me", withCookie(cookie))).json()) as Agent;
    expect(me.name).toBe("Sara Malik");
  });

  it("refuses an empty name and a script address for the photo", async () => {
    const { cookie } = await signedIn();
    expect((await callApi("/me/profile", jsonRequest("PATCH", { name: "  " }, cookie))).status).toBe(400);
    expect((await callApi("/me/profile", jsonRequest("PATCH", { avatarUrl: "javascript:alert(1)" }, cookie))).status).toBe(400);
  });

  it("needs a session", async () => {
    expect((await callApi("/me/profile")).status).toBe(401);
  });
});

describe("changing the email address", () => {
  it("waits for the new address's link, then switches", async () => {
    const { me, cookie } = await signedIn();
    const requested = await callApi("/me/email-change", jsonRequest("POST", { newEmail: "New@Example.com", currentPassword: PASSWORD }, cookie));
    expect(((await requested.json()) as Profile).pendingEmail).toBe("new@example.com");
    const [link] = await db.select().from(emailChanges).where(eq(emailChanges.userId, me.userId));
    expect(link.newEmail).toBe("new@example.com");

    const token = await addEmailChange(me.userId, "new@example.com");
    const opened = await callApi(`/account/email-change/${token}`);
    expect((await opened.json()) as EmailChangeLink).toEqual({ status: "valid", newEmail: "new@example.com" });
    expect((await callApi(`/account/email-change/${token}`, jsonRequest("POST", {}))).status).toBe(204);
    const user = await userRow(me.userId);
    expect(user.email).toBe("new@example.com");
    expect(user.pendingEmail).toBeNull();
    expect((await callApi(`/account/email-change/${token}`)).status).toBe(404);
  });

  it("needs the current password, and tells the current address", async () => {
    const { me, cookie } = await signedIn();
    const wrong = await callApi("/me/email-change", jsonRequest("POST", { newEmail: "thief@example.com", currentPassword: "nope-nope-1" }, cookie));
    expect(wrong.status).toBe(403);
    expect(await db.select().from(emailChanges).where(eq(emailChanges.userId, me.userId))).toHaveLength(0);

    await callApi("/me/email-change", jsonRequest("POST", { newEmail: "new-home@example.com", currentPassword: PASSWORD }, cookie));
    await runDueJobs(db, env, jobHandlers, new Date());
    const [notice] = await db.select().from(outbox).where(eq(outbox.toAddress, me.email));
    expect(notice.subject).toBe("A change to your sign-in email was requested");
    expect(notice.textBody).toContain("new-home@example.com");
  });

  it("refuses your own address and someone else's", async () => {
    const { workspaceId, me, cookie } = await signedIn();
    const teammate = await addAgent(workspaceId);
    const own = await callApi("/me/email-change", jsonRequest("POST", { newEmail: me.email, currentPassword: PASSWORD }, cookie));
    expect(await messageOf(own)).toBe("That's already your email.");
    const taken = await callApi("/me/email-change", jsonRequest("POST", { newEmail: teammate.email, currentPassword: PASSWORD }, cookie));
    expect(taken.status).toBe(409);
  });

  it("resends with a new link, and cancels", async () => {
    const { me, cookie } = await signedIn();
    expect((await callApi("/me/email-change/resend", jsonRequest("POST", {}, cookie))).status).toBe(409);
    await callApi("/me/email-change", jsonRequest("POST", { newEmail: "later@example.com", currentPassword: PASSWORD }, cookie));
    const [first] = await db.select().from(emailChanges).where(eq(emailChanges.userId, me.userId));
    await callApi("/me/email-change/resend", jsonRequest("POST", {}, cookie));
    const afterResend = await db.select().from(emailChanges).where(eq(emailChanges.userId, me.userId));
    expect(afterResend).toHaveLength(1);
    expect(afterResend[0].id).not.toBe(first.id);
    const cancelled = await callApi("/me/email-change", jsonRequest("DELETE", {}, cookie));
    expect(((await cancelled.json()) as Profile).pendingEmail).toBeNull();
    expect(await db.select().from(emailChanges).where(eq(emailChanges.userId, me.userId))).toHaveLength(0);
  });

  it("says when a link has expired", async () => {
    const { me } = await signedIn();
    const token = await addEmailChange(me.userId, "old-link@example.com", -1);
    expect(await (await callApi(`/account/email-change/${token}`)).json()).toEqual({ status: "expired" });
    expect((await callApi(`/account/email-change/${token}`, jsonRequest("POST", {}))).status).toBe(410);
  });
});

describe("changing the password", () => {
  it("needs the current password, and signs out other browsers but not this one", async () => {
    const { me, cookie } = await signedIn();
    const otherBrowser = await signInAs(me);
    const wrong = await callApi("/me/password", jsonRequest("POST", { currentPassword: "nope-nope-1", newPassword: NEW_PASSWORD }, cookie));
    expect(wrong.status).toBe(403);
    const weak = await callApi("/me/password", jsonRequest("POST", { currentPassword: PASSWORD, newPassword: "short" }, cookie));
    expect(weak.status).toBe(400);
    const changed = await callApi("/me/password", jsonRequest("POST", { currentPassword: PASSWORD, newPassword: NEW_PASSWORD }, cookie));
    expect(changed.status).toBe(204);
    expect(await verifyPassword(NEW_PASSWORD, (await userRow(me.userId)).passwordHash ?? "")).toBe(true);
    expect((await callApi("/me", withCookie(cookie))).status).toBe(200);
    expect((await callApi("/me", withCookie(otherBrowser))).status).toBe(401);
  });
});

/** An admin's API key, the secret as the caller would send it. */
async function newApiKey(cookie: string): Promise<string> {
  const created = await callApi("/api-keys", jsonRequest("POST", { name: "Script" }, cookie));
  return ((await created.json()) as { apiKey: ApiKey; secret: string }).secret;
}

function withKey(secret: string): RequestInit {
  return { headers: { Authorization: `Bearer ${secret}` } };
}

describe("an API key cannot change the sign-in email", () => {
  it("refuses to start, resend or cancel an email change", async () => {
    // Only a role with Manage settings can create an API key.
    const workspaceId = await addWorkspace();
    const me = await addAgent(workspaceId, { roleId: "admin" });
    const cookie = await signInAs(me);
    const secret = await newApiKey(cookie);
    const jsonWithKey = { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" };

    const started = await callApi("/me/email-change", {
      method: "POST",
      headers: jsonWithKey,
      body: JSON.stringify({ newEmail: "taken-over@example.com", currentPassword: PASSWORD }),
    });
    expect(started.status).toBe(403);
    expect(await db.select().from(emailChanges).where(eq(emailChanges.userId, me.userId))).toHaveLength(0);

    await callApi("/me/email-change", jsonRequest("POST", { newEmail: "mine@example.com", currentPassword: PASSWORD }, cookie));
    expect((await callApi("/me/email-change/resend", { method: "POST", headers: jsonWithKey })).status).toBe(403);
    expect((await callApi("/me/email-change", { method: "DELETE", headers: jsonWithKey })).status).toBe(403);
    expect(await db.select().from(emailChanges).where(eq(emailChanges.userId, me.userId))).toHaveLength(1);
  });
});

describe("a new password turns off the person's API keys and connected apps", () => {
  async function adminWithAccess() {
    const workspaceId = await addWorkspace();
    const me = await addAgent(workspaceId, { roleId: "admin" });
    const cookie = await signInAs(me);
    const teammate = await addAgent(workspaceId, { roleId: "admin" });
    return { me, cookie, myKey: await newApiKey(cookie), teammateKey: await newApiKey(await signInAs(teammate)), app: await connectApp(cookie) };
  }

  it("on a reset: their keys and apps stop, refreshing too, and a teammate's key keeps working", async () => {
    const { me, myKey, teammateKey, app } = await adminWithAccess();
    expect((await callApi("/tickets?view=all", withKey(myKey))).status).toBe(200);

    const token = await addResetLink(me.userId);
    expect((await callApi(`/account/password-reset/${token}`, jsonRequest("POST", { password: NEW_PASSWORD }))).status).toBe(204);

    expect((await callApi("/tickets?view=all", withKey(myKey))).status).toBe(401);
    expect((await callApi("/tickets?view=all", withKey(teammateKey))).status).toBe(200);
    expect((await mcpCall(app.access_token, "tools/list")).status).toBe(401);
    expect((await refresh(app.clientId, app.refresh_token)).status).toBe(400);
  });

  it("on a change from the profile", async () => {
    const { cookie, myKey, app } = await adminWithAccess();
    const changed = await callApi("/me/password", jsonRequest("POST", { currentPassword: PASSWORD, newPassword: NEW_PASSWORD }, cookie));
    expect(changed.status).toBe(204);
    expect((await callApi("/tickets?view=all", withKey(myKey))).status).toBe(401);
    expect((await mcpCall(app.access_token, "tools/list")).status).toBe(401);
    expect((await refresh(app.clientId, app.refresh_token)).status).toBe(400);
  });
});

describe("password reset", () => {
  it("answers the same whether or not the email has an account", async () => {
    const { me } = await signedIn();
    const known = await callApi("/account/password-reset", jsonRequest("POST", { email: me.email }));
    const unknown = await callApi("/account/password-reset", jsonRequest("POST", { email: "nobody@example.com" }));
    expect(known.status).toBe(204);
    expect(unknown.status).toBe(204);
  });

  it("stores an hour-long link only for an account with a password, at most once a minute", async () => {
    const { me } = await signedIn();
    const now = new Date();
    await requestPasswordReset(env, db, me.email.toUpperCase(), now);
    await requestPasswordReset(env, db, me.email, now);
    await requestPasswordReset(env, db, "nobody@example.com", now);
    const links = await db.select().from(passwordResets).where(eq(passwordResets.userId, me.userId));
    expect(links).toHaveLength(1);
    expect(Date.parse(links[0].expiresAt) - Date.parse(links[0].createdAt)).toBe(60 * 60_000);
  });

  it("sets the new password once, and signs the account out everywhere", async () => {
    const { me, cookie } = await signedIn();
    const token = await addResetLink(me.userId);
    expect((await (await callApi(`/account/password-reset/${token}`)).json()) as PasswordResetLink).toEqual({ status: "valid", email: me.email });
    const weak = await callApi(`/account/password-reset/${token}`, jsonRequest("POST", { password: "short" }));
    expect(weak.status).toBe(400);
    const reset = await callApi(`/account/password-reset/${token}`, jsonRequest("POST", { password: NEW_PASSWORD }));
    expect(reset.status).toBe(204);
    expect(await db.select().from(sessions).where(eq(sessions.userId, me.userId))).toHaveLength(0);
    expect((await callApi("/me", withCookie(cookie))).status).toBe(401);
    expect(await (await callApi(`/account/password-reset/${token}`)).json()).toEqual({ status: "expired" });
    const again = await callApi(`/account/password-reset/${token}`, jsonRequest("POST", { password: NEW_PASSWORD }));
    expect(again.status).toBe(410);
  });

  it("knows expired and unknown links", async () => {
    const { me } = await signedIn();
    const expired = await addResetLink(me.userId, -1);
    expect(await (await callApi(`/account/password-reset/${expired}`)).json()).toEqual({ status: "expired" });
    expect((await callApi("/account/password-reset/not-a-token")).status).toBe(404);
  });
});

describe("invites", () => {
  it("let someone new set their name and password, then sign them in", async () => {
    const { workspaceId, me } = await signedIn();
    const invited = await addInvite(workspaceId, { inviterAgentId: me.agentId });
    const invite = (await (await callApi(`/invites/${invited.token}`)).json()) as Invite;
    expect(invite).toEqual({ workspaceName: "Test workspace", inviterName: me.name, email: invited.email, status: "pending", hasAccount: false });

    const weak = await callApi(`/invites/${invited.token}/accept`, jsonRequest("POST", { kind: "newAccount", name: "Jonas", password: "short" }));
    expect(weak.status).toBe(400);
    const accepted = await callApi(`/invites/${invited.token}/accept`, jsonRequest("POST", { kind: "newAccount", name: " Jonas ", password: NEW_PASSWORD }));
    expect(accepted.status).toBe(200);
    expect(((await accepted.json()) as Agent).status).toBe("active");
    const cookie = sessionCookieFrom(accepted);
    expect(((await (await callApi("/me", withCookie(cookie))).json()) as Agent).name).toBe("Jonas");

    const used = await callApi(`/invites/${invited.token}/accept`, jsonRequest("POST", { kind: "newAccount", name: "Jonas", password: NEW_PASSWORD }));
    expect(used.status).toBe(409);
    expect(((await (await callApi(`/invites/${invited.token}`)).json()) as Invite).status).toBe("accepted");
  });

  it("let someone with an account join with their password", async () => {
    const elsewhere = await addAgent(await addWorkspace("Another company"));
    const { workspaceId, me } = await signedIn();
    const invited = await addInvite(workspaceId, { inviterAgentId: me.agentId, existingUserId: elsewhere.userId });
    expect(((await (await callApi(`/invites/${invited.token}`)).json()) as Invite).hasAccount).toBe(true);
    const wrong = await callApi(`/invites/${invited.token}/accept`, jsonRequest("POST", { kind: "existingAccount", password: "wrong-password-1" }));
    expect(wrong.status).toBe(403);
    const newAccount = await callApi(`/invites/${invited.token}/accept`, jsonRequest("POST", { kind: "newAccount", name: "X", password: NEW_PASSWORD }));
    expect(newAccount.status).toBe(409);
    const joined = await callApi(`/invites/${invited.token}/accept`, jsonRequest("POST", { kind: "existingAccount", password: PASSWORD }));
    expect(joined.status).toBe(200);
    expect(((await joined.json()) as Agent).id).toBe(invited.agentId);
  });

  it("expire after 7 days, or when the teammate is moved to Trash", async () => {
    const { workspaceId, me } = await signedIn();
    const old = await addInvite(workspaceId, { inviterAgentId: me.agentId, expiresInHours: -1 });
    expect(((await (await callApi(`/invites/${old.token}`)).json()) as Invite).status).toBe("expired");
    const accept = await callApi(`/invites/${old.token}/accept`, jsonRequest("POST", { kind: "newAccount", name: "Ana", password: NEW_PASSWORD }));
    expect(accept.status).toBe(410);

    const trashed = await addInvite(workspaceId, { inviterAgentId: me.agentId });
    await db.update(agents).set({ trashedAt: new Date().toISOString() }).where(eq(agents.id, trashed.agentId));
    expect(((await (await callApi(`/invites/${trashed.token}`)).json()) as Invite).status).toBe("expired");
  });

  it("are a 404 when the link is unknown", async () => {
    expect((await callApi("/invites/not-a-token")).status).toBe(404);
  });
});

describe("emailed links", () => {
  async function sentTo(workspaceId: string, address: string): Promise<string> {
    await runDueJobs(db, env, jobHandlers, new Date());
    const [email] = await db
      .select()
      .from(outbox)
      .where(and(eq(outbox.workspaceId, workspaceId), eq(outbox.toAddress, address)));
    return email.textBody;
  }

  it("start at APP_URL, whatever hostname the request came in on", async () => {
    const workspaceId = await addWorkspace();
    const admin = await addAgent(workspaceId, { roleId: "admin" });
    const cookie = await signInAs(admin);
    // Another hostname that reaches the same Worker, like a help centre's custom domain.
    const request = new Request("https://help.customer-domain.example/api/agents", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie, Origin: "https://help.customer-domain.example" },
      body: JSON.stringify({ email: "jonas@example.com", roleId: "agent" }),
    });
    expect((await exports.default.fetch(request)).status).toBe(201);

    const text = await sentTo(workspaceId, "jonas@example.com");
    expect(text).toContain(`${env.APP_URL}/invite/`);
    expect(text).not.toContain("customer-domain");
  });

  it("get their token when the email goes: none waits in the queue, and the link keeps only its hash", async () => {
    const { workspaceId, me } = await signedIn();
    await requestPasswordReset(env, db, me.email, new Date());
    const [queued] = await db
      .select()
      .from(jobs)
      .where(and(eq(jobs.workspaceId, workspaceId), eq(jobs.kind, "email.account")));
    expect(JSON.stringify(queued.payload)).not.toMatch(/[0-9a-f]{64}/);
    const [waiting] = await db.select().from(passwordResets).where(eq(passwordResets.userId, me.userId));
    expect(waiting.tokenHash).toBeNull();

    const text = await sentTo(workspaceId, me.email);
    const token = /\/reset-password\/([0-9a-f]{64})/.exec(text)?.[1] ?? "";
    const [sent] = await db.select().from(passwordResets).where(eq(passwordResets.userId, me.userId));
    expect(sent.tokenHash).toBe(await hashToken(token));
    expect(await (await callApi(`/account/password-reset/${token}`)).json()).toEqual({ status: "valid", email: me.email });
  });

  it("aren't sent once the link is gone, like an email change cancelled before its email went", async () => {
    const { workspaceId, cookie } = await signedIn();
    await callApi("/me/email-change", jsonRequest("POST", { newEmail: "changed-mind@example.com", currentPassword: PASSWORD }, cookie));
    await callApi("/me/email-change", jsonRequest("DELETE", {}, cookie));
    await runDueJobs(db, env, jobHandlers, new Date());
    const sent = await db
      .select()
      .from(outbox)
      .where(and(eq(outbox.workspaceId, workspaceId), eq(outbox.toAddress, "changed-mind@example.com")));
    expect(sent).toHaveLength(0);
  });
});
