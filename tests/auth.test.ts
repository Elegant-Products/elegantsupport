import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { Agent, SignInResult } from "../src/shared/types";
import { hashPassword, verifyPassword } from "../src/worker/auth/passwords";
import { agents } from "../src/worker/db/schema";
import { addAgent, addWorkspace, callApi, db, jsonRequest, PASSWORD, signInAs, withCookie } from "./support/world";

describe("passwords", () => {
  it("verifies the right password and refuses a wrong one, without storing it", async () => {
    const stored = await hashPassword("a-long-password-1");
    expect(stored).not.toContain("a-long-password-1");
    expect(await verifyPassword("a-long-password-1", stored)).toBe(true);
    expect(await verifyPassword("a-long-password-2", stored)).toBe(false);
  });
});

describe("signing in", () => {
  it("sets an httpOnly, secure session cookie and returns the agent", async () => {
    const agent = await addAgent(await addWorkspace());
    const response = await callApi("/auth/sign-in", jsonRequest("POST", { email: agent.email.toUpperCase(), password: PASSWORD }));
    expect(response.status).toBe(200);
    const setCookie = response.headers.get("Set-Cookie") ?? "";
    expect(setCookie).toMatch(/^__Host-es_session=/);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("Secure");
    expect(setCookie).toContain("SameSite=Lax");
    const signedIn = ((await response.json()) as SignInResult).agent;
    expect(signedIn?.id).toBe(agent.agentId);
    expect(signedIn?.email).toBe(agent.email);
  });

  it("refuses a wrong password with the mock's message", async () => {
    const agent = await addAgent(await addWorkspace());
    const response = await callApi("/auth/sign-in", jsonRequest("POST", { email: agent.email, password: "not-the-password-1" }));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ message: "That email and password don't match. Check them and try again." });
  });

  it("answers an unknown email exactly like a wrong password", async () => {
    const response = await callApi("/auth/sign-in", jsonRequest("POST", { email: "nobody@example.com", password: PASSWORD }));
    expect(response.status).toBe(401);
  });

  it("stops after five wrong passwords for one email", async () => {
    const agent = await addAgent(await addWorkspace());
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await callApi("/auth/sign-in", jsonRequest("POST", { email: agent.email, password: "wrong-password-1" }));
    }
    const response = await callApi("/auth/sign-in", jsonRequest("POST", { email: agent.email, password: PASSWORD }));
    expect(response.status).toBe(429);
  });

  it("lets no more than five wrong passwords through when they are all sent at once", async () => {
    const agent = await addAgent(await addWorkspace());
    const attempts: Promise<Response>[] = [];
    for (let index = 0; index < 12; index++) {
      attempts.push(callApi("/auth/sign-in", jsonRequest("POST", { email: agent.email, password: `wrong-${index}` })));
    }
    const statuses = (await Promise.all(attempts)).map((response) => response.status);
    expect(statuses.filter((status) => status === 401)).toHaveLength(5);
    expect(statuses.filter((status) => status === 429)).toHaveLength(7);
  });

  it("doesn't count a right password against the limit", async () => {
    const workspaceId = await addWorkspace();
    const agent = await addAgent(workspaceId);
    const cookie = await signInAs(agent);
    for (let index = 0; index < 6; index++) {
      const change = await callApi("/me/password", jsonRequest("POST", { currentPassword: PASSWORD, newPassword: PASSWORD }, cookie));
      // The same password again is refused (400), but only after the current one was checked.
      expect(change.status).toBe(400);
    }
  });

  it("refuses an agent who was moved to Trash", async () => {
    const agent = await addAgent(await addWorkspace(), { trashed: true });
    const response = await callApi("/auth/sign-in", jsonRequest("POST", { email: agent.email, password: PASSWORD }));
    expect(response.status).toBe(403);
  });

  it("refuses a sign-in form posted from another site", async () => {
    const agent = await addAgent(await addWorkspace());
    const response = await callApi("/auth/sign-in", {
      method: "POST",
      headers: { "Content-Type": "text/plain", Origin: "https://evil.example" },
      body: JSON.stringify({ email: agent.email, password: PASSWORD }),
    });
    expect(response.status).toBe(403);
  });
});

describe("the session", () => {
  it("lets the signed-in agent read themselves and their workspace", async () => {
    const workspaceId = await addWorkspace("Lumen Plugins");
    const agent = await addAgent(workspaceId);
    const cookie = await signInAs(agent);
    const me = (await (await callApi("/me", withCookie(cookie))).json()) as Agent;
    expect(me.id).toBe(agent.agentId);
    expect(me.stats).toEqual({ avgFirstResponseMinutes: null, chatsHandled: 0 });
    const workspace = await (await callApi("/workspace", withCookie(cookie))).json();
    expect(workspace).toMatchObject({ id: workspaceId, name: "Lumen Plugins" });
  });

  it("answers 401 without a session", async () => {
    const response = await callApi("/me");
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ message: "You're signed out. Sign in again to carry on." });
  });

  it("stops working once the agent signs out", async () => {
    const agent = await addAgent(await addWorkspace());
    const cookie = await signInAs(agent);
    const signOut = await callApi("/auth/sign-out", { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" } });
    expect(signOut.status).toBe(204);
    expect(signOut.headers.get("Set-Cookie")).toContain("Max-Age=0");
    const response = await callApi("/me", withCookie(cookie));
    expect(response.status).toBe(401);
  });

  it("stops working once the agent is moved to Trash", async () => {
    const workspaceId = await addWorkspace();
    const agent = await addAgent(workspaceId);
    const cookie = await signInAs(agent);
    await db.update(agents).set({ trashedAt: new Date().toISOString() }).where(eq(agents.id, agent.agentId));
    const response = await callApi("/me", withCookie(cookie));
    expect(response.status).toBe(401);
  });
});
