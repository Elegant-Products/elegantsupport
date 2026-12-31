import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import type { AutoCloseSettings, AutomationRule, AutomationRuleInput, BusinessHours, Ticket } from "../src/shared/types";
import { agents, automationRules, jobs, savedReplies, tickets, workspaces, workspaceSettings } from "../src/worker/db/schema";
import { AUTO_CLOSE_JOB, autoCloseJob, closeStalePendingTicketsEverywhere } from "../src/worker/domain/auto-close";
import { runAutomationRules } from "../src/worker/domain/automation-engine";
import { saveBusinessHours } from "../src/worker/domain/business-hours";
import { createCustomerConversation } from "../src/worker/domain/customer-conversations";
import { addAgentMessage } from "../src/worker/domain/replies";
import { getFullTicket } from "../src/worker/domain/ticket-records";
import { toWorkspace } from "../src/worker/domain/workspace";
import { runDueJobs } from "../src/worker/jobs/run-jobs";
import { addSavedReply, addTeam, AFTER_HOURS, DURING_HOURS, nineToFive, workspaceWithAdmin } from "./support/automation-world";
import { addMailbox, customerWrites, deliver, memberFor, rawEmail } from "./support/email-world";
import { addAgent, addTag, addTicket, addWorkspace, callApi, db, jsonRequest, withCookie } from "./support/world";

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

function daysAgo(days: number): string {
  return new Date(Date.now() - days * DAY_MS).toISOString();
}

async function saveRule(cookie: string, input: AutomationRuleInput): Promise<Response> {
  return callApi("/automation-rules", jsonRequest("POST", input, cookie));
}

async function createRule(cookie: string, input: Partial<AutomationRuleInput>): Promise<AutomationRule> {
  const response = await saveRule(cookie, {
    name: `Rule ${crypto.randomUUID().slice(0, 6)}`,
    enabled: true,
    trigger: "conversation_created",
    conditions: [],
    actions: [{ kind: "setPriority", priority: "high" }],
    ...input,
  });
  expect(response.status).toBe(200);
  return (await response.json()) as AutomationRule;
}

async function listRules(cookie: string): Promise<AutomationRule[]> {
  const response = await callApi("/automation-rules", withCookie(cookie));
  expect(response.status).toBe(200);
  return (await response.json()) as AutomationRule[];
}

async function ticketOf(workspaceId: string, ticketId: string): Promise<Ticket> {
  return getFullTicket(db, workspaceId, ticketId);
}

/** A message from the contact form, which may or may not have passed Turnstile. */
async function contactFormTicket(workspaceId: string, email: string, turnstilePassed: boolean): Promise<string> {
  const input = {
    channel: "widget" as const,
    customer: { email, name: "" },
    subject: "Hello",
    body: "Hello",
    attachmentIds: [],
    sentFrom: null,
    turnstilePassed,
    widgetVisitorId: null,
  };
  const conversation = await createCustomerConversation(env, db, workspaceId, input, new Date());
  return conversation.ticketId;
}

async function useHours(workspaceId: string, hours: BusinessHours): Promise<void> {
  const workspace = await db.query.workspaces.findFirst({ where: eq(workspaces.id, workspaceId) });
  await saveBusinessHours(db, toWorkspace(workspace!), hours, new Date());
}

describe("business hours", () => {
  it("start as weekdays nine to five in the workspace's timezone, and save sorted", async () => {
    const { adminCookie } = await workspaceWithAdmin();
    const first = (await (await callApi("/settings/business-hours", withCookie(adminCookie))).json()) as BusinessHours;
    expect(first.timezone).toBe("Europe/London");
    expect(first.days.monday).toEqual([{ start: "09:00", end: "17:00" }]);
    expect(first.days.sunday).toEqual([]);

    const hours = nineToFive();
    hours.days.friday = [
      { start: "13:30", end: "16:00" },
      { start: "09:00", end: "12:30" },
    ];
    const response = await callApi("/settings/business-hours", jsonRequest("PUT", hours, adminCookie));
    expect(response.status).toBe(200);
    const saved = (await response.json()) as BusinessHours;
    expect(saved.days.friday[0].start).toBe("09:00");
  });

  it("refuse overlapping hours, an empty away reply and an unknown timezone", async () => {
    const { adminCookie } = await workspaceWithAdmin();
    const overlapping = nineToFive();
    overlapping.days.monday = [
      { start: "09:00", end: "12:00" },
      { start: "11:00", end: "14:00" },
    ];
    const emptyReply = nineToFive();
    emptyReply.awayReply.body = " ";
    const badZone = { ...nineToFive(), timezone: "Mars/Olympus" };
    for (const hours of [overlapping, emptyReply, badZone]) {
      const response = await callApi("/settings/business-hours", jsonRequest("PUT", hours, adminCookie));
      expect(response.status).toBe(422);
    }
  });

  it("can only be changed with Manage settings, and stay in their own workspace", async () => {
    const { agentCookie, adminCookie } = await workspaceWithAdmin();
    expect((await callApi("/settings/business-hours", jsonRequest("PUT", nineToFive(), agentCookie))).status).toBe(403);

    await callApi("/settings/business-hours", jsonRequest("PUT", nineToFive(), adminCookie));
    const other = await workspaceWithAdmin();
    const theirs = (await (await callApi("/settings/business-hours", withCookie(other.adminCookie))).json()) as BusinessHours;
    expect(theirs.timezone).toBe("Europe/London");
  });
});

describe("automation rules", () => {
  it("are created at the bottom, changed in place and listed in order", async () => {
    const { adminCookie } = await workspaceWithAdmin();
    const first = await createRule(adminCookie, { name: "First" });
    const second = await createRule(adminCookie, { name: "Second" });
    const changed = await saveRule(adminCookie, {
      id: first.id,
      name: "First, renamed",
      enabled: false,
      trigger: "customer_replied",
      conditions: [],
      actions: first.actions,
    });
    expect(changed.status).toBe(200);
    const rules = await listRules(adminCookie);
    expect(rules.map((rule) => rule.name)).toEqual(["First, renamed", "Second"]);
    expect(rules[0]).toMatchObject({ enabled: false, trigger: "customer_replied", runCount: 0, lastRunAt: null });
    expect(rules[1].id).toBe(second.id);
  });

  it("refuse a missing name or action, a name in use (Trash too) and things that were deleted", async () => {
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    const kept = await createRule(adminCookie, { name: "Billing" });
    const trashed = await createRule(adminCookie, { name: "Refunds" });
    await db.update(automationRules).set({ trashedAt: new Date().toISOString() }).where(eq(automationRules.id, trashed.id));
    const deletedTag = await addTag(workspaceId, true);

    const noName = await saveRule(adminCookie, { name: " ", enabled: true, trigger: "conversation_created", conditions: [], actions: kept.actions });
    expect(noName.status).toBe(422);
    const noActions = await saveRule(adminCookie, { name: "Nothing", enabled: true, trigger: "conversation_created", conditions: [], actions: [] });
    expect(noActions.status).toBe(422);
    const sameName = await saveRule(adminCookie, { name: "billing", enabled: true, trigger: "conversation_created", conditions: [], actions: kept.actions });
    expect(sameName.status).toBe(409);
    const inTrash = await saveRule(adminCookie, { name: "Refunds", enabled: true, trigger: "conversation_created", conditions: [], actions: kept.actions });
    expect(inTrash.status).toBe(409);
    expect(((await inTrash.json()) as { message: string }).message).toContain("is in Trash");
    const goneTag = await saveRule(adminCookie, {
      name: "Tagger",
      enabled: true,
      trigger: "conversation_created",
      conditions: [],
      actions: [{ kind: "addTag", tagId: deletedTag }],
    });
    expect(goneTag.status).toBe(422);
    const badShape = await callApi("/automation-rules", jsonRequest("POST", { name: "x", actions: [{ kind: "explode" }] }, adminCookie));
    expect(badShape.status).toBe(400);
  });

  it("reorder only when the list matches, leaving rules in Trash at the bottom", async () => {
    const { adminCookie } = await workspaceWithAdmin();
    const a = await createRule(adminCookie, {});
    const b = await createRule(adminCookie, {});
    const c = await createRule(adminCookie, {});
    await db.update(automationRules).set({ trashedAt: new Date().toISOString() }).where(eq(automationRules.id, b.id));

    const stale = await callApi("/automation-rules/order", jsonRequest("PUT", { ruleIds: [a.id] }, adminCookie));
    expect(stale.status).toBe(409);
    const response = await callApi("/automation-rules/order", jsonRequest("PUT", { ruleIds: [c.id, a.id] }, adminCookie));
    expect(response.status).toBe(200);
    expect(((await response.json()) as AutomationRule[]).map((rule) => rule.id)).toEqual([c.id, a.id]);
    const trashedRow = await db.query.automationRules.findFirst({ where: eq(automationRules.id, b.id) });
    expect(trashedRow?.position).toBe(2);
  });

  it("need Manage settings to change", async () => {
    const { agentCookie } = await workspaceWithAdmin();
    expect((await listRules(agentCookie)).length).toBe(0);
    const response = await saveRule(agentCookie, {
      name: "Mine",
      enabled: true,
      trigger: "conversation_created",
      conditions: [],
      actions: [{ kind: "setPriority", priority: "low" }],
    });
    expect(response.status).toBe(403);
  });

  it("can't see, change or point at another workspace's records", async () => {
    const mine = await workspaceWithAdmin();
    const theirs = await workspaceWithAdmin();
    const theirRule = await createRule(theirs.adminCookie, { name: "Theirs" });
    const theirTag = await addTag(theirs.workspaceId);

    expect(await listRules(mine.adminCookie)).toEqual([]);
    const changeTheirs = await saveRule(mine.adminCookie, {
      id: theirRule.id,
      name: "Mine now",
      enabled: true,
      trigger: "conversation_created",
      conditions: [],
      actions: theirRule.actions,
    });
    expect(changeTheirs.status).toBe(404);
    const useTheirTag = await saveRule(mine.adminCookie, {
      name: "Tagger",
      enabled: true,
      trigger: "conversation_created",
      conditions: [],
      actions: [{ kind: "addTag", tagId: theirTag }],
    });
    expect(useTheirTag.status).toBe(422);
    const reorderTheirs = await callApi("/automation-rules/order", jsonRequest("PUT", { ruleIds: [theirRule.id] }, mine.adminCookie));
    expect(reorderTheirs.status).toBe(409);
  });
});

describe("the automation engine", () => {
  it("runs matching rules in order; each sees what the ones above did", async () => {
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    const mei = await addAgent(workspaceId);
    const refund = await addTag(workspaceId);
    await createRule(adminCookie, {
      name: "Tag refunds",
      conditions: [{ kind: "subjectContains", text: " REFUND " }],
      actions: [{ kind: "addTag", tagId: refund }],
    });
    await createRule(adminCookie, {
      name: "Refunds to Mei",
      conditions: [{ kind: "tag", tagId: refund }],
      actions: [{ kind: "assign", to: { kind: "agent", agentId: mei.agentId } }],
    });
    await createRule(adminCookie, { name: "Replies only", trigger: "customer_replied", actions: [{ kind: "setPriority", priority: "urgent" }] });
    const ticketId = await addTicket(workspaceId, { subject: "Refund for my order" });

    await runAutomationRules(env, db, workspaceId, "conversation_created", ticketId, DURING_HOURS);
    const ticket = await ticketOf(workspaceId, ticketId);
    expect(ticket.tagIds).toEqual([refund]);
    expect(ticket.assignee).toEqual({ kind: "agent", agentId: mei.agentId });
    expect(ticket.priority).toBe("normal");
    const event = ticket.messages.find((message) => message.event === "assignedByRule");
    expect(event).toMatchObject({ authorName: "Refunds to Mei", eventDetail: mei.name.split(" ")[0] });
    const rules = await listRules(adminCookie);
    expect(rules.map((rule) => rule.runCount)).toEqual([1, 1, 0]);
    expect(rules[0].lastRunAt).toBe(DURING_HOURS.toISOString());
  });

  it("takes turns within a team, skipping members in Trash", async () => {
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    const ana = await addAgent(workspaceId);
    const ben = await addAgent(workspaceId);
    const gone = await addAgent(workspaceId, { trashed: true });
    const team = await addTeam(workspaceId, [ana.agentId, gone.agentId, ben.agentId]);
    await createRule(adminCookie, { actions: [{ kind: "assign", to: { kind: "team", teamId: team } }] });

    const assignees: string[] = [];
    for (let index = 0; index < 3; index += 1) {
      const ticketId = await addTicket(workspaceId);
      await runAutomationRules(env, db, workspaceId, "conversation_created", ticketId, DURING_HOURS);
      const ticket = await ticketOf(workspaceId, ticketId);
      assignees.push(ticket.assignee.kind === "agent" ? ticket.assignee.agentId : "none");
    }
    expect(assignees).toEqual([ana.agentId, ben.agentId, ana.agentId]);
  });

  it("never lets one rule start another: a status a rule sets doesn't run status rules", async () => {
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    await createRule(adminCookie, { actions: [{ kind: "setStatus", status: "pending" }] });
    await createRule(adminCookie, { trigger: "status_changed", actions: [{ kind: "setPriority", priority: "urgent" }] });
    const ticketId = await addTicket(workspaceId, { snoozedUntil: new Date(Date.now() + DAY_MS).toISOString() });

    await runAutomationRules(env, db, workspaceId, "conversation_created", ticketId, DURING_HOURS);
    const ticket = await ticketOf(workspaceId, ticketId);
    expect(ticket.status).toBe("pending");
    expect(ticket.priority).toBe("normal");
  });

  it("changes tickets the way an agent does: the new assignee is emailed, closing asks for a rating, webhooks are queued", async () => {
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    const mei = await addAgent(workspaceId);
    await callApi("/webhooks", jsonRequest("POST", { url: "https://hooks.example.com/rules", events: ["conversation.assigned"] }, adminCookie));
    await createRule(adminCookie, {
      actions: [
        { kind: "assign", to: { kind: "agent", agentId: mei.agentId } },
        { kind: "setStatus", status: "closed" },
      ],
    });
    const ticketId = await addTicket(workspaceId);

    await runAutomationRules(env, db, workspaceId, "conversation_created", ticketId, DURING_HOURS);
    const queued = await db.select().from(jobs).where(eq(jobs.workspaceId, workspaceId));
    // email.notification is Mei's "assigned to you" notification email (her default preferences).
    expect(queued.map((job) => job.kind).sort()).toEqual(["email.notification", "satisfaction.ask", "webhook.deliver"]);
  });

  it("runs status rules when an agent changes the status", async () => {
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    await createRule(adminCookie, { trigger: "status_changed", actions: [{ kind: "setPriority", priority: "urgent" }] });
    const ticketId = await addTicket(workspaceId);
    await callApi(`/tickets/${ticketId}`, jsonRequest("PATCH", { status: "pending" }, adminCookie));
    expect((await ticketOf(workspaceId, ticketId)).priority).toBe("urgent");
  });

  it("sends the out-of-hours reply and saved replies as the workspace", async () => {
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    await useHours(workspaceId, nineToFive());
    const savedReplyId = await addSavedReply(workspaceId, "Thanks!\nWe'll look at your invoice today.");
    await createRule(adminCookie, { conditions: [{ kind: "businessHours", open: false }], actions: [{ kind: "sendSavedReply", savedReplyId }] });
    const ticketId = await addTicket(workspaceId);

    await runAutomationRules(env, db, workspaceId, "conversation_created", ticketId, AFTER_HOURS);
    const ticket = await ticketOf(workspaceId, ticketId);
    const replies = ticket.messages.filter((message) => message.kind === "reply");
    expect(replies.map((reply) => reply.authorName)).toEqual(["Test workspace", "Test workspace"]);
    expect(replies[0]).toMatchObject({ authorId: "automation", body: nineToFive().awayReply.body });
    expect(ticket.preview).toBe("Thanks!");
    expect(ticket.messageCount).toBe(3);
    const savedReply = await db.query.savedReplies.findFirst({ where: eq(savedReplies.id, savedReplyId) });
    expect(savedReply?.usageCount).toBe(1);
  });

  it("sends the out-of-hours reply to a live chat only while nobody is online", async () => {
    const { workspaceId } = await workspaceWithAdmin();
    await useHours(workspaceId, nineToFive());
    const chat = await addTicket(workspaceId, { chat: "waiting" });
    await runAutomationRules(env, db, workspaceId, "conversation_created", chat, AFTER_HOURS);
    expect((await ticketOf(workspaceId, chat)).messageCount).toBe(1);

    await db.update(agents).set({ availability: "away" }).where(eq(agents.workspaceId, workspaceId));
    await runAutomationRules(env, db, workspaceId, "conversation_created", chat, AFTER_HOURS);
    expect((await ticketOf(workspaceId, chat)).messageCount).toBe(2);
  });

  it("sends the out-of-hours reply to the widget only when it doesn't answer email", async () => {
    const { workspaceId } = await workspaceWithAdmin();
    await addMailbox(workspaceId);
    const hours = nineToFive();
    hours.awayReply.answersEmail = false;
    const email = await addTicket(workspaceId);
    const contactForm = await contactFormTicket(workspaceId, "visitor@example.com", true);
    await useHours(workspaceId, hours);
    await runAutomationRules(env, db, workspaceId, "conversation_created", email, AFTER_HOURS);
    await runAutomationRules(env, db, workspaceId, "conversation_created", contactForm, AFTER_HOURS);
    expect((await ticketOf(workspaceId, email)).messageCount).toBe(1);
    expect((await ticketOf(workspaceId, contactForm)).messageCount).toBe(2);
  });

  it("sends no out-of-hours reply while open", async () => {
    const { workspaceId } = await workspaceWithAdmin();
    await useHours(workspaceId, nineToFive());
    const email = await addTicket(workspaceId);
    await runAutomationRules(env, db, workspaceId, "conversation_created", email, DURING_HOURS);
    expect((await ticketOf(workspaceId, email)).messageCount).toBe(1);
  });

  it("refuses a ticket's fourth automatic reply in 24 hours, so two auto-responders can't loop", async () => {
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    const savedReplyId = await addSavedReply(workspaceId, "Thanks, we got your message.");
    await createRule(adminCookie, { trigger: "customer_replied", actions: [{ kind: "sendSavedReply", savedReplyId }] });
    const ticketId = await addTicket(workspaceId);
    const start = new Date("2026-10-21T12:00:00Z");
    for (const hours of [0, 1, 2, 23]) {
      await runAutomationRules(env, db, workspaceId, "customer_replied", ticketId, new Date(start.getTime() + hours * HOUR_MS));
    }
    expect((await ticketOf(workspaceId, ticketId)).messageCount).toBe(4);
    // The first reply is now more than 24 hours old, so one more may go.
    await runAutomationRules(env, db, workspaceId, "customer_replied", ticketId, new Date(start.getTime() + DAY_MS + 60_000));
    expect((await ticketOf(workspaceId, ticketId)).messageCount).toBe(5);
  });

  it("sends no automatic reply to a contact form's address unless the form passed Turnstile", async () => {
    const { workspaceId } = await workspaceWithAdmin();
    await addMailbox(workspaceId);
    const unchecked = await contactFormTicket(workspaceId, "stranger@example.com", false);
    const checked = await contactFormTicket(workspaceId, "visitor@example.com", true);
    await useHours(workspaceId, nineToFive());
    await runAutomationRules(env, db, workspaceId, "conversation_created", unchecked, AFTER_HOURS);
    await runAutomationRules(env, db, workspaceId, "conversation_created", checked, AFTER_HOURS);
    expect((await ticketOf(workspaceId, unchecked)).messageCount).toBe(1);
    expect((await ticketOf(workspaceId, checked)).messageCount).toBe(2);
  });

  it("sends the automatic reply to a contact form's address that has written in by email before", async () => {
    const { workspaceId } = await workspaceWithAdmin();
    const mailbox = await addMailbox(workspaceId);
    await customerWrites(mailbox, { from: "Ana Silva <ana@example.com>" });
    const ticketId = await contactFormTicket(workspaceId, "ana@example.com", false);
    await useHours(workspaceId, nineToFive());
    await runAutomationRules(env, db, workspaceId, "conversation_created", ticketId, AFTER_HOURS);
    expect((await ticketOf(workspaceId, ticketId)).messageCount).toBe(2);
  });

  it("sends a customer_replied saved reply when a contact form's customer first answers by email", async () => {
    const { workspaceId, admin, adminCookie } = await workspaceWithAdmin();
    const mailbox = await addMailbox(workspaceId);
    const savedReplyId = await addSavedReply(workspaceId, "Thanks, we got your reply.");
    await createRule(adminCookie, { trigger: "customer_replied", actions: [{ kind: "sendSavedReply", savedReplyId }] });
    const ticketId = await contactFormTicket(workspaceId, "lena@example.com", false);
    await addAgentMessage(env, db, await memberFor(admin), ticketId, { kind: "reply", body: "Which plan are you on?", attachmentIds: [] }, new Date());

    const replyAddress = mailbox.inboundAddress.replace("@", `+${ticketId}@`);
    await deliver(rawEmail({ from: "lena@example.com", to: replyAddress, body: "The yearly one." }), { from: "lena@example.com", to: replyAddress });
    const replies = (await ticketOf(workspaceId, ticketId)).messages.filter((message) => message.kind === "reply");
    expect(replies.map((reply) => reply.body)).toEqual(["Which plan are you on?", "Thanks, we got your reply."]);
  });

  it("skips disabled rules, rules in Trash, and an assignee who was removed", async () => {
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    const leaver = await addAgent(workspaceId);
    await createRule(adminCookie, { enabled: false, actions: [{ kind: "setPriority", priority: "urgent" }] });
    const trashed = await createRule(adminCookie, { actions: [{ kind: "setPriority", priority: "low" }] });
    await db.update(automationRules).set({ trashedAt: new Date().toISOString() }).where(eq(automationRules.id, trashed.id));
    await createRule(adminCookie, { actions: [{ kind: "assign", to: { kind: "agent", agentId: leaver.agentId } }] });
    await db.update(agents).set({ trashedAt: new Date().toISOString() }).where(eq(agents.id, leaver.agentId));
    const ticketId = await addTicket(workspaceId);

    await runAutomationRules(env, db, workspaceId, "conversation_created", ticketId, DURING_HOURS);
    const ticket = await ticketOf(workspaceId, ticketId);
    expect(ticket.priority).toBe("normal");
    expect(ticket.assignee).toEqual({ kind: "none" });
  });

  it("only uses its own workspace's rules", async () => {
    const mine = await workspaceWithAdmin();
    const theirs = await workspaceWithAdmin();
    await createRule(theirs.adminCookie, { actions: [{ kind: "setPriority", priority: "urgent" }] });
    const ticketId = await addTicket(mine.workspaceId);
    await runAutomationRules(env, db, mine.workspaceId, "conversation_created", ticketId, DURING_HOURS);
    expect((await ticketOf(mine.workspaceId, ticketId)).priority).toBe("normal");
  });
});

describe("auto-close", () => {
  async function saveAutoClose(cookie: string, settings: AutoCloseSettings): Promise<Response> {
    return callApi("/settings/auto-close", jsonRequest("PUT", settings, cookie));
  }

  it("starts off, refuses days outside 1 to 365, and needs Manage settings", async () => {
    const { adminCookie, agentCookie } = await workspaceWithAdmin();
    const first = await callApi("/settings/auto-close", withCookie(agentCookie));
    expect(await first.json()).toEqual({ enabled: false, days: 7 });
    expect((await saveAutoClose(adminCookie, { enabled: true, days: 0 })).status).toBe(422);
    expect((await saveAutoClose(adminCookie, { enabled: true, days: 2.5 })).status).toBe(422);
    expect((await saveAutoClose(agentCookie, { enabled: true, days: 7 })).status).toBe(403);
  });

  /** Runs the closing jobs the sweep queued (other tests' jobs aren't this test's business). */
  async function runClosingJobs(): Promise<void> {
    await runDueJobs(db, env, { [AUTO_CLOSE_JOB]: autoCloseJob }, new Date());
  }

  /** The hourly sweep, then the jobs it queued. */
  async function sweepAndRunJobs(): Promise<void> {
    await closeStalePendingTicketsEverywhere(db, new Date());
    await runClosingJobs();
  }

  it("closes tickets already past the limit on the next hourly sweep, not while saving, and says so in the thread", async () => {
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    const stale = await addTicket(workspaceId, { status: "pending", lastMessageAt: daysAgo(8) });
    const recent = await addTicket(workspaceId, { status: "pending", lastMessageAt: daysAgo(2) });
    const open = await addTicket(workspaceId, { status: "open", lastMessageAt: daysAgo(30) });
    const other = await addWorkspace();
    const theirs = await addTicket(other, { status: "pending", lastMessageAt: daysAgo(30) });

    expect((await saveAutoClose(adminCookie, { enabled: true, days: 7 })).status).toBe(200);
    expect((await ticketOf(workspaceId, stale)).status).toBe("pending");

    await sweepAndRunJobs();
    const closed = await ticketOf(workspaceId, stale);
    expect(closed.status).toBe("closed");
    expect(closed.messages.at(-1)).toMatchObject({ event: "autoClosed", eventDetail: "7", authorId: "automation" });
    expect((await ticketOf(workspaceId, recent)).status).toBe("pending");
    expect((await ticketOf(workspaceId, open)).status).toBe("open");
    expect((await ticketOf(other, theirs)).status).toBe("pending");
  });

  it("leaves a ticket alone when it was answered, or auto-close turned off, before its job ran", async () => {
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    await saveAutoClose(adminCookie, { enabled: true, days: 3 });
    const answered = await addTicket(workspaceId, { status: "pending", lastMessageAt: daysAgo(4) });
    const waiting = await addTicket(workspaceId, { status: "pending", lastMessageAt: daysAgo(4) });
    await closeStalePendingTicketsEverywhere(db, new Date());
    await db.update(tickets).set({ lastMessageAt: new Date().toISOString() }).where(eq(tickets.id, answered));
    await runClosingJobs();
    expect((await ticketOf(workspaceId, answered)).status).toBe("pending");
    expect((await ticketOf(workspaceId, waiting)).status).toBe("closed");

    const later = await addTicket(workspaceId, { status: "pending", lastMessageAt: daysAgo(4) });
    await closeStalePendingTicketsEverywhere(db, new Date());
    await saveAutoClose(adminCookie, { enabled: false, days: 3 });
    await runClosingJobs();
    expect((await ticketOf(workspaceId, later)).status).toBe("pending");
  });

  it("goes on to the other workspaces when one fails", async () => {
    const broken = await addWorkspace();
    // Days that aren't a number make that workspace's sweep throw.
    await db
      .insert(workspaceSettings)
      .values({ workspaceId: broken, kind: "autoClose", value: { enabled: true, days: "never" }, updatedAt: new Date().toISOString() });
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    await saveAutoClose(adminCookie, { enabled: true, days: 3 });
    const ticketId = await addTicket(workspaceId, { status: "pending", lastMessageAt: daysAgo(4) });
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await sweepAndRunJobs();
    } finally {
      logged.mockRestore();
    }
    expect((await ticketOf(workspaceId, ticketId)).status).toBe("closed");
  });
});
