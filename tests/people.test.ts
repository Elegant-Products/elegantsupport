import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { Agent, Customer, Role, Team, TicketSummary, TrashedCustomer } from "../src/shared/types";
import { agents, customers, invites, teams, tickets, users } from "../src/worker/db/schema";
import { jobHandlers } from "../src/worker/jobs/handlers";
import { runDueJobs } from "../src/worker/jobs/run-jobs";
import { addInvite } from "./support/account-links";
import { addAgent, addTicket, addWorkspace, callApi, db, jsonRequest, signInAs, withCookie } from "./support/world";

async function signedIn(roleId = "admin") {
  const workspaceId = await addWorkspace();
  const me = await addAgent(workspaceId, { roleId });
  const cookie = await signInAs(me);
  return { workspaceId, me, cookie };
}

async function getJson<T>(cookie: string, path: string): Promise<T> {
  const response = await callApi(path, withCookie(cookie));
  expect(response.status).toBe(200);
  return (await response.json()) as T;
}

async function messageOf(response: Response): Promise<string> {
  return ((await response.json()) as { message: string }).message;
}

describe("the team", () => {
  it("lists everyone not in Trash, invited people included", async () => {
    const { workspaceId, me, cookie } = await signedIn();
    const teammate = await addAgent(workspaceId);
    await addAgent(workspaceId, { trashed: true });
    const invited = await addInvite(workspaceId, { inviterAgentId: me.agentId });
    const list = await getJson<Agent[]>(cookie, "/agents");
    expect(new Set(list.map((agent) => agent.id))).toEqual(new Set([me.agentId, teammate.agentId, invited.agentId]));
  });

  it("lists the built-in roles first, without billing or reports", async () => {
    const { cookie } = await signedIn("agent");
    const roles = await getJson<Role[]>(cookie, "/roles");
    expect(roles.map((role) => role.id)).toEqual(["owner", "admin", "agent", "writers"]);
    expect(roles[0].permissions).toEqual(["manageTeam", "manageSettings", "editKnowledgeBase", "workTickets", "deleteTickets"]);
    expect(roles[2].permissions).toEqual(["workTickets"]);
  });
});

describe("inviting", () => {
  it("adds the person as invited, with a link whose token only exists once its email goes", async () => {
    const { workspaceId, cookie } = await signedIn();
    const response = await callApi("/agents", jsonRequest("POST", { email: "Jonas@Example.com", roleId: "agent" }, cookie));
    expect(response.status).toBe(201);
    const agent = (await response.json()) as Agent;
    expect(agent).toMatchObject({ name: "jonas", email: "jonas@example.com", status: "invited", roleId: "agent" });
    const [invite] = await db.select().from(invites).where(eq(invites.agentId, agent.id));
    expect(invite.workspaceId).toBe(workspaceId);
    expect(invite.tokenHash).toBeNull();
    await runDueJobs(db, env, jobHandlers, new Date());
    const [sent] = await db.select().from(invites).where(eq(invites.agentId, agent.id));
    expect(sent.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    const days = (Date.parse(invite.expiresAt) - Date.parse(invite.createdAt)) / 86_400_000;
    expect(days).toBe(7);
  });

  it("sends at most 20 invites a day per workspace", async () => {
    const { cookie } = await signedIn();
    for (let sent = 0; sent < 20; sent += 1) {
      const invited = await callApi("/agents", jsonRequest("POST", { email: `person-${sent}-${crypto.randomUUID()}@example.com`, roleId: "agent" }, cookie));
      expect(invited.status).toBe(201);
    }
    const refused = await callApi("/agents", jsonRequest("POST", { email: "one-more@example.com", roleId: "agent" }, cookie));
    expect(refused.status).toBe(429);
    expect(await messageOf(refused)).toBe("Your workspace has sent 20 invites in the last 24 hours, the most it can. Invite more tomorrow.");

    // Another workspace has its own 20.
    const other = await signedIn();
    expect((await callApi("/agents", jsonRequest("POST", { email: "one-more@example.com", roleId: "agent" }, other.cookie))).status).toBe(201);
  });

  it("refuses someone already on the team, or in Trash, with the mock's messages", async () => {
    const { workspaceId, cookie } = await signedIn();
    const teammate = await addAgent(workspaceId);
    const trashed = await addAgent(workspaceId, { trashed: true });
    const again = await callApi("/agents", jsonRequest("POST", { email: teammate.email, roleId: "agent" }, cookie));
    expect(again.status).toBe(409);
    expect(await messageOf(again)).toBe(`${teammate.email} is already on your team.`);
    const inTrash = await callApi("/agents", jsonRequest("POST", { email: trashed.email, roleId: "agent" }, cookie));
    expect(await messageOf(inTrash)).toBe(`${trashed.email} is in Trash. Restore them from Trash instead.`);
  });

  it("invites someone who has an account in another workspace without making a second account", async () => {
    const elsewhere = await addAgent(await addWorkspace("Another company"));
    const { cookie } = await signedIn();
    const response = await callApi("/agents", jsonRequest("POST", { email: elsewhere.email, roleId: "agent" }, cookie));
    expect(response.status).toBe(201);
    const people = await db.select().from(users).where(eq(users.email, elsewhere.email));
    expect(people).toHaveLength(1);
  });

  it("won't make anyone owner, or give a role that doesn't exist", async () => {
    const { cookie } = await signedIn();
    const owner = await callApi("/agents", jsonRequest("POST", { email: "a@example.com", roleId: "owner" }, cookie));
    expect(owner.status).toBe(409);
    const unknown = await callApi("/agents", jsonRequest("POST", { email: "b@example.com", roleId: "nope" }, cookie));
    expect(unknown.status).toBe(404);
  });

  it("checks the email address", async () => {
    const { cookie } = await signedIn();
    const response = await callApi("/agents", jsonRequest("POST", { email: "not an email", roleId: "agent" }, cookie));
    expect(response.status).toBe(400);
  });

  it("needs manageTeam", async () => {
    const { cookie } = await signedIn("agent");
    const response = await callApi("/agents", jsonRequest("POST", { email: "c@example.com", roleId: "agent" }, cookie));
    expect(response.status).toBe(403);
  });
});

describe("changing roles", () => {
  it("gives a teammate another role", async () => {
    const { workspaceId, cookie } = await signedIn();
    const teammate = await addAgent(workspaceId);
    const response = await callApi(`/agents/${teammate.agentId}/role`, jsonRequest("PUT", { roleId: "writers" }, cookie));
    expect(response.status).toBe(200);
    expect(((await response.json()) as Agent).roleId).toBe("writers");
  });

  it("leaves the owner and yourself alone, and makes nobody owner", async () => {
    const { workspaceId, me, cookie } = await signedIn();
    const owner = await addAgent(workspaceId, { roleId: "owner" });
    const teammate = await addAgent(workspaceId);
    const self = await callApi(`/agents/${me.agentId}/role`, jsonRequest("PUT", { roleId: "agent" }, cookie));
    expect(await messageOf(self)).toBe("You can't change your own role. Ask another admin.");
    const ofOwner = await callApi(`/agents/${owner.agentId}/role`, jsonRequest("PUT", { roleId: "agent" }, cookie));
    expect(ofOwner.status).toBe(409);
    const toOwner = await callApi(`/agents/${teammate.agentId}/role`, jsonRequest("PUT", { roleId: "owner" }, cookie));
    expect(toOwner.status).toBe(409);
  });

  it("needs manageTeam", async () => {
    const { workspaceId, cookie } = await signedIn("agent");
    const teammate = await addAgent(workspaceId);
    const response = await callApi(`/agents/${teammate.agentId}/role`, jsonRequest("PUT", { roleId: "admin" }, cookie));
    expect(response.status).toBe(403);
  });
});

describe("teams", () => {
  it("creates and updates a team, and each member's teamIds follow", async () => {
    const { workspaceId, me, cookie } = await signedIn();
    const teammate = await addAgent(workspaceId);
    const created = await callApi("/teams", jsonRequest("POST", { name: " Billing ", description: "Refunds", memberIds: [me.agentId] }, cookie));
    expect(created.status).toBe(201);
    const team = (await created.json()) as Team;
    expect(team).toMatchObject({ name: "Billing", memberIds: [me.agentId] });

    const updated = await callApi(`/teams/${team.id}`, jsonRequest("PUT", { name: "Billing", description: "", memberIds: [teammate.agentId] }, cookie));
    expect(((await updated.json()) as Team).memberIds).toEqual([teammate.agentId]);
    const everyone = await getJson<Agent[]>(cookie, "/agents");
    expect(everyone.find((agent) => agent.id === teammate.agentId)?.teamIds).toEqual([team.id]);
    expect(everyone.find((agent) => agent.id === me.agentId)?.teamIds).toEqual([]);
  });

  it("keeps members in Trash when the team is saved without them", async () => {
    const { workspaceId, cookie } = await signedIn();
    const trashed = await addAgent(workspaceId);
    const created = await callApi("/teams", jsonRequest("POST", { name: "Plugins", description: "", memberIds: [trashed.agentId] }, cookie));
    const team = (await created.json()) as Team;
    await db.update(agents).set({ trashedAt: new Date().toISOString() }).where(eq(agents.id, trashed.agentId));
    await callApi(`/teams/${team.id}`, jsonRequest("PUT", { name: "Plugins", description: "", memberIds: [] }, cookie));
    await db.update(agents).set({ trashedAt: null }).where(eq(agents.id, trashed.agentId));
    const [restored] = await getJson<Team[]>(cookie, "/teams");
    expect(restored.memberIds).toEqual([trashed.agentId]);
  });

  it("need unique names, Trash included", async () => {
    const { workspaceId, cookie } = await signedIn();
    await db.insert(teams).values({
      id: `tm_${crypto.randomUUID()}`,
      workspaceId,
      name: "Billing",
      description: "",
      createdAt: new Date().toISOString(),
      trashedAt: new Date().toISOString(),
    });
    const response = await callApi("/teams", jsonRequest("POST", { name: "billing", description: "", memberIds: [] }, cookie));
    expect(response.status).toBe(409);
    expect(await messageOf(response)).toBe("A team called Billing is in Trash. Restore it from Trash instead.");
  });

  it("need manageTeam to change", async () => {
    const { cookie } = await signedIn("agent");
    const response = await callApi("/teams", jsonRequest("POST", { name: "Mine", description: "", memberIds: [] }, cookie));
    expect(response.status).toBe(403);
    expect((await callApi("/teams", withCookie(cookie))).status).toBe(200);
  });
});

describe("customers", () => {
  it("are found by name, email or company, with their open ticket count", async () => {
    const { workspaceId, cookie } = await signedIn();
    const ticketId = await addTicket(workspaceId);
    const [ticket] = await db.select().from(tickets).where(eq(tickets.id, ticketId));
    await db.update(customers).set({ company: "Rossi Studio" }).where(eq(customers.id, ticket.customerId));
    await addTicket(workspaceId);
    const found = await getJson<Customer[]>(cookie, "/customers?search=STUDIO");
    expect(found.map((customer) => customer.id)).toEqual([ticket.customerId]);
    expect(found[0].ticketCount).toBe(1);
    expect(await getJson<Customer[]>(cookie, "/customers")).toHaveLength(2);
  });

  it("open one customer and their tickets", async () => {
    const { workspaceId, cookie } = await signedIn();
    const ticketId = await addTicket(workspaceId);
    const [ticket] = await db.select().from(tickets).where(eq(tickets.id, ticketId));
    const customer = await getJson<Customer>(cookie, `/customers/${ticket.customerId}`);
    expect(customer.name).toBe("Marco Rossi");
    const list = await getJson<TicketSummary[]>(cookie, `/customers/${ticket.customerId}/tickets`);
    expect(list.map((summary) => summary.id)).toEqual([ticketId]);
  });

  it("need workTickets", async () => {
    const { cookie } = await signedIn("writers");
    expect((await callApi("/customers", withCookie(cookie))).status).toBe(403);
  });
});

describe("workspace isolation", () => {
  it("never shows or changes another workspace's people", async () => {
    const theirs = await addWorkspace("Another company");
    const theirAgent = await addAgent(theirs);
    const theirTicket = await addTicket(theirs);
    const [ticket] = await db.select().from(tickets).where(eq(tickets.id, theirTicket));
    const { me, cookie } = await signedIn();

    expect((await getJson<Agent[]>(cookie, "/agents")).map((agent) => agent.id)).toEqual([me.agentId]);
    expect(await getJson<Customer[]>(cookie, "/customers")).toEqual([]);
    expect((await callApi(`/customers/${ticket.customerId}`, withCookie(cookie))).status).toBe(404);
    expect((await callApi(`/customers/${ticket.customerId}/tickets`, withCookie(cookie))).status).toBe(404);
    const roleChange = await callApi(`/agents/${theirAgent.agentId}/role`, jsonRequest("PUT", { roleId: "agent" }, cookie));
    expect(roleChange.status).toBe(404);
    const team = await callApi("/teams", jsonRequest("POST", { name: "Mixed", description: "", memberIds: [theirAgent.agentId] }, cookie));
    expect(team.status).toBe(404);
  });
});

describe("customers in Trash", () => {
  it("say how many conversations deleting them for good takes with them, and take all of them", async () => {
    const { workspaceId, cookie } = await signedIn();
    const first = await addTicket(workspaceId);
    const second = await addTicket(workspaceId);
    const inTrash = await addTicket(workspaceId);
    const [ticket] = await db.select().from(tickets).where(eq(tickets.id, first));
    for (const ticketId of [second, inTrash]) {
      await db.update(tickets).set({ customerId: ticket.customerId }).where(eq(tickets.id, ticketId));
    }
    await db.update(tickets).set({ trashedAt: new Date().toISOString() }).where(eq(tickets.id, inTrash));
    await callApi(`/trash/customer/${ticket.customerId}`, jsonRequest("PUT", {}, cookie));

    const [listed] = await getJson<TrashedCustomer[]>(cookie, "/trash/customer");
    expect(listed).toMatchObject({ id: ticket.customerId, ticketCount: 2, conversationCount: 3 });

    const deleted = await callApi(`/trash/customer/${ticket.customerId}`, jsonRequest("DELETE", {}, cookie));
    expect(deleted.status).toBe(204);
    const left = await db.select().from(tickets).where(eq(tickets.customerId, ticket.customerId));
    expect(left).toEqual([]);
  });

  it("count and delete only their own workspace's conversations", async () => {
    const theirs = await addWorkspace("Another company");
    const theirTicket = await addTicket(theirs);
    const [their] = await db.select().from(tickets).where(eq(tickets.id, theirTicket));
    await db.update(customers).set({ trashedAt: new Date().toISOString() }).where(eq(customers.id, their.customerId));
    const { cookie } = await signedIn();

    expect(await getJson<TrashedCustomer[]>(cookie, "/trash/customer")).toEqual([]);
    const refused = await callApi(`/trash/customer/${their.customerId}`, jsonRequest("DELETE", {}, cookie));
    expect(refused.status).toBe(404);
    expect(await db.select().from(tickets).where(eq(tickets.id, theirTicket))).toHaveLength(1);
  });
});
