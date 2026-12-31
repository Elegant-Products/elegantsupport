import { env } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { CustomerRating, SatisfactionSettings, TicketPatch } from "../src/shared/types";
import { hashToken } from "../src/worker/auth/tokens";
import { customers, jobs, messages, outbox, ratingRequests, tickets } from "../src/worker/db/schema";
import { ratingEmail } from "../src/worker/domain/rating-email";
import { badRatingNotification, recordRating } from "../src/worker/domain/satisfaction";
import { getFullTicket } from "../src/worker/domain/ticket-records";
import { askForRating } from "../src/worker/hooks/automations";
import { jobHandlers } from "../src/worker/jobs/handlers";
import { runDueJobs } from "../src/worker/jobs/run-jobs";
import { newId } from "../src/worker/lib/ids";
import { workspaceWithAdmin } from "./support/automation-world";
import { addMailbox, customerWrites, ticketsOf } from "./support/email-world";
import { addAgent, addTicket, addWorkspace, callApi, db, jsonRequest, signInAs, withCookie } from "./support/world";

const HOUR_MS = 60 * 60_000;

/** A reply in the ticket's thread, by an agent unless said otherwise. */
async function addReply(workspaceId: string, ticketId: string, authorId = "ag_someone"): Promise<void> {
  await db.insert(messages).values({
    id: newId("msg"),
    workspaceId,
    ticketId,
    kind: "reply",
    authorId,
    authorName: "Sara Malik",
    body: "Here you go.",
    createdAt: new Date().toISOString(),
  });
}

/** Closes the ticket and runs the rating job once its delay has passed. Returns how many emails asked for a rating. */
async function ratingEmailsAfterClosing(workspaceId: string, ticketId: string): Promise<number> {
  await db.update(tickets).set({ status: "closed" }).where(eq(tickets.id, ticketId));
  await askForRating(env, db, workspaceId, ticketId);
  await runDueJobs(db, env, jobHandlers, new Date(Date.now() + 25 * HOUR_MS));
  const requests = await db.select().from(ratingRequests).where(eq(ratingRequests.ticketId, ticketId));
  return requests.length;
}

async function waitingRatingJobs(workspaceId: string, ticketId: string): Promise<number> {
  const waiting = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.workspaceId, workspaceId), eq(jobs.kind, "satisfaction.ask"), eq(jobs.status, "pending")));
  return waiting.filter((job) => (job.payload as { ticketId: string }).ticketId === ticketId).length;
}

const ORIGIN = "https://helpdesk.example.com";

/** A rating link for the ticket, as the email would carry it. */
async function addRatingLink(workspaceId: string, ticketId: string, expiresInHours = 24): Promise<string> {
  const token = crypto.randomUUID().replaceAll("-", "");
  const now = Date.now();
  await db.insert(ratingRequests).values({
    id: newId("job"),
    workspaceId,
    ticketId,
    tokenHash: await hashToken(token),
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + expiresInHours * HOUR_MS).toISOString(),
  });
  return token;
}

function postForm(path: string, fields: Record<string, string>): Promise<Response> {
  return callApi(path, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: ORIGIN },
    body: new URLSearchParams(fields).toString(),
  });
}

describe("satisfaction settings", () => {
  it("start on with the default question and save what the mock saves", async () => {
    const { adminCookie } = await workspaceWithAdmin();
    const first = (await (await callApi("/settings/satisfaction", withCookie(adminCookie))).json()) as SatisfactionSettings;
    expect(first).toEqual({ enabled: true, question: "How would you rate the help you received?", askForComment: true, delayHours: 24 });
    const response = await callApi("/settings/satisfaction", jsonRequest("PUT", { ...first, question: "  How did we do?  ", delayHours: 4 }, adminCookie));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ question: "How did we do?", delayHours: 4 });
  });

  it("refuse an empty question, a long one and a delay not in the list, and need Manage settings", async () => {
    const { adminCookie, agentCookie } = await workspaceWithAdmin();
    const base: SatisfactionSettings = { enabled: true, question: "How did we do?", askForComment: false, delayHours: 1 };
    for (const settings of [
      { ...base, question: " " },
      { ...base, question: "x".repeat(121) },
      { ...base, delayHours: 2 },
    ]) {
      expect((await callApi("/settings/satisfaction", jsonRequest("PUT", settings, adminCookie))).status).toBe(400);
    }
    expect((await callApi("/settings/satisfaction", jsonRequest("PUT", base, agentCookie))).status).toBe(403);
  });

  it("stay in their own workspace", async () => {
    const mine = await workspaceWithAdmin();
    const theirs = await workspaceWithAdmin();
    await callApi("/settings/satisfaction", jsonRequest("PUT", { enabled: false, question: "", askForComment: false, delayHours: 0 }, mine.adminCookie));
    const other = (await (await callApi("/settings/satisfaction", withCookie(theirs.adminCookie))).json()) as SatisfactionSettings;
    expect(other.enabled).toBe(true);
  });
});

describe("asking for a rating", () => {
  it("queues the email for the delay, then sends it with three one-click links", async () => {
    const { workspaceId } = await workspaceWithAdmin();
    const ticketId = await addTicket(workspaceId, { status: "closed", subject: "Export stops at 1,000 rows" });
    await addReply(workspaceId, ticketId);
    await askForRating(env, db, workspaceId, ticketId);
    const [job] = await db.select().from(jobs).where(eq(jobs.workspaceId, workspaceId));
    expect(job.kind).toBe("satisfaction.ask");
    const delay = Date.parse(job.runAt) - Date.parse(job.createdAt);
    expect(Math.round(delay / HOUR_MS)).toBe(24);

    await runDueJobs(db, env, jobHandlers, new Date(Date.parse(job.runAt) + 1000));
    // The job sends the email itself, so its links never wait in the queue: to the customer, with links that open the rating page.
    expect(
      await db
        .select()
        .from(jobs)
        .where(and(eq(jobs.workspaceId, workspaceId), eq(jobs.kind, "email.system"))),
    ).toHaveLength(0);
    const [sent] = await db.select().from(outbox).where(eq(outbox.workspaceId, workspaceId));
    const email = { to: sent.toAddress, subject: sent.subject, text: sent.textBody };
    const ticket = await getFullTicket(db, workspaceId, ticketId);
    const customer = await db.query.customers.findFirst({ where: eq(customers.id, ticket.customerId) });
    expect(email.to).toBe(customer?.email);
    // From the ticket's mailbox (its support address isn't confirmed, so its inbound address), and an answer comes back to the ticket.
    expect(sent.fromAddress).toMatch(/<mb_[0-9a-f]+@inbound\.example\.com>$/);
    expect(sent.replyTo).toMatch(new RegExp(`<mb_[0-9a-f]+\\+${ticketId}@inbound\\.example\\.com>$`));
    expect(email.subject).toBe(`How did we do? [#${ticket.number}]`);
    expect(email.text).toContain("Export stops at 1,000 rows");
    const token = /\/api\/rate\/([0-9a-f]{64})\?score=good/.exec(email.text)?.[1] ?? "";
    expect((await callApi(`/rate/${token}?score=good`)).status).toBe(200);

    const [request] = await db.select().from(ratingRequests).where(eq(ratingRequests.ticketId, ticketId));
    expect(request.id).toBe(job.id);
    expect(Date.parse(request.expiresAt) - Date.parse(request.createdAt)).toBe(30 * 24 * HOUR_MS);

    // Running the job again replaces its link instead of adding a second one.
    await jobHandlers["satisfaction.ask"](db, env, job);
    expect(await db.select().from(ratingRequests).where(eq(ratingRequests.ticketId, ticketId))).toHaveLength(1);
  });

  it("asks nobody when ratings are off, the ticket is rated, or it reopened before the email went", async () => {
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    const reopened = await addTicket(workspaceId, { status: "closed" });
    await addReply(workspaceId, reopened);
    await askForRating(env, db, workspaceId, reopened);
    await db.update(tickets).set({ status: "open" }).where(eq(tickets.id, reopened));
    await runDueJobs(db, env, jobHandlers, new Date(Date.now() + 25 * HOUR_MS));
    expect(await db.select().from(ratingRequests).where(eq(ratingRequests.ticketId, reopened))).toHaveLength(0);

    await callApi("/settings/satisfaction", jsonRequest("PUT", { enabled: false, question: "", askForComment: false, delayHours: 0 }, adminCookie));
    const closed = await addTicket(workspaceId, { status: "closed" });
    await askForRating(env, db, workspaceId, closed);
    const queued = await db
      .select()
      .from(jobs)
      .where(and(eq(jobs.workspaceId, workspaceId), eq(jobs.status, "pending")));
    expect(queued).toHaveLength(0);
  });

  it("follows the agent's choice, whichever way the ticket is closed", async () => {
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    const close = (ticketId: string, askForRating?: boolean) =>
      callApi(`/tickets/${ticketId}`, jsonRequest("PATCH", { status: "closed", askForRating }, adminCookie));
    const sendAndClose = (ticketId: string, askForRating?: boolean) =>
      callApi(
        `/tickets/${ticketId}/messages`,
        jsonRequest("POST", { kind: "reply", body: "All done.", attachmentIds: [], finish: "closeTicket", askForRating }, adminCookie),
      );
    const closeInBulk = (ticketId: string, askForRating?: boolean) =>
      callApi("/tickets/bulk", jsonRequest("POST", { ticketIds: [ticketId], change: { kind: "status", status: "closed", askForRating } }, adminCookie));

    for (const closeTicket of [close, sendAndClose, closeInBulk]) {
      const notAsked = await addTicket(workspaceId);
      expect((await closeTicket(notAsked, false)).ok).toBe(true);
      expect((await getFullTicket(db, workspaceId, notAsked)).status).toBe("closed");
      expect(await waitingRatingJobs(workspaceId, notAsked)).toBe(0);

      const asked = await addTicket(workspaceId);
      expect((await closeTicket(asked, true)).ok).toBe(true);
      expect(await waitingRatingJobs(workspaceId, asked)).toBe(1);
    }

    // Left out, as an API caller may, the customer is asked.
    const byDefault = await addTicket(workspaceId);
    await close(byDefault);
    expect(await waitingRatingJobs(workspaceId, byDefault)).toBe(1);
  });

  it("lets the latest close decide, without touching other tickets", async () => {
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    const change = (ticketId: string, patch: TicketPatch) => callApi(`/tickets/${ticketId}`, jsonRequest("PATCH", patch, adminCookie));
    const ticketId = await addTicket(workspaceId);
    const other = await addTicket(workspaceId);
    await change(other, { status: "closed", askForRating: true });

    await change(ticketId, { status: "closed", askForRating: true });
    await change(ticketId, { status: "open" });
    await change(ticketId, { status: "closed", askForRating: true });
    expect(await waitingRatingJobs(workspaceId, ticketId)).toBe(1);

    await change(ticketId, { status: "open" });
    await change(ticketId, { status: "closed", askForRating: false });
    expect(await waitingRatingJobs(workspaceId, ticketId)).toBe(0);
    expect(await waitingRatingJobs(workspaceId, other)).toBe(1);
  });

  it("asks only when a person or the AI teammate answered", async () => {
    const { workspaceId } = await workspaceWithAdmin();
    const unanswered = await addTicket(workspaceId);
    expect(await ratingEmailsAfterClosing(workspaceId, unanswered)).toBe(0);

    const awayReplyOnly = await addTicket(workspaceId);
    await addReply(workspaceId, awayReplyOnly, "automation");
    expect(await ratingEmailsAfterClosing(workspaceId, awayReplyOnly)).toBe(0);

    const answeredByAi = await addTicket(workspaceId);
    await addReply(workspaceId, answeredByAi, "ai");
    expect(await ratingEmailsAfterClosing(workspaceId, answeredByAi)).toBe(1);
  });

  it("never asks an automated sender, even after a reply", async () => {
    const senders = [
      { from: "marco@example.com", headers: [], emails: 1 },
      { from: "reports@example.com", headers: ["Feedback-ID: 1.us-east-1.abc:AmazonSES"], emails: 0 },
      { from: "news@example.com", headers: ["List-Unsubscribe: <https://example.com/unsubscribe>"], emails: 0 },
      { from: "alerts@example.com", headers: [], emails: 0 },
      { from: "no-reply@example.com", headers: [], emails: 0 },
    ];
    for (const { from, headers, emails } of senders) {
      const workspaceId = await addWorkspace();
      await customerWrites(await addMailbox(workspaceId), { from, headers });
      const [ticket] = await ticketsOf(workspaceId);
      await addReply(workspaceId, ticket.id);
      expect(await ratingEmailsAfterClosing(workspaceId, ticket.id), from).toBe(emails);
    }
  });

  it("writes the email like the settings preview", () => {
    const email = ratingEmail({
      appUrl: "https://help.example.com",
      token: "abc",
      workspaceName: "Lumen <Plugins>",
      customerName: "Tom Becker",
      ticketNumber: 1034,
      ticketSubject: "Translate the errors",
      question: "How did we do?",
      askForComment: true,
    });
    expect(email.text).toContain("Hi Tom,");
    expect(email.text).toContain("Good: https://help.example.com/api/rate/abc?score=good");
    expect(email.text).toContain("you can add a comment after");
    expect(email.html).toContain("Lumen &lt;Plugins&gt;");
  });
});

describe("the rating pages", () => {
  it("record a rating only on the form's POST, then take a comment", async () => {
    const { workspaceId } = await workspaceWithAdmin();
    const ticketId = await addTicket(workspaceId, { status: "closed" });
    const token = await addRatingLink(workspaceId, ticketId);

    const opened = await callApi(`/rate/${token}?score=okay`);
    expect(opened.status).toBe(200);
    expect(opened.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(await opened.text()).toContain('button[value="okay"]');
    expect((await getFullTicket(db, workspaceId, ticketId)).messageCount).toBe(1);

    const rated = await postForm(`/rate/${token}`, { score: "okay" });
    expect(rated.status).toBe(200);
    expect(await rated.text()).toContain(`/api/rate/${token}/comment`);
    const commented = await postForm(`/rate/${token}/comment`, { comment: "  Took a few emails.  " });
    expect(commented.status).toBe(200);

    const ticket = await getFullTicket(db, workspaceId, ticketId);
    const event = ticket.messages.at(-1);
    expect(event).toMatchObject({ kind: "event", event: "rated", authorId: ticket.customerId, authorName: ticket.customerName });
    expect(event?.rating).toEqual({ score: "okay", comment: "Took a few emails." });
  });

  it("rate each conversation once, and only while it is closed", async () => {
    const { workspaceId } = await workspaceWithAdmin();
    const ticketId = await addTicket(workspaceId, { status: "closed" });
    const token = await addRatingLink(workspaceId, ticketId);
    expect((await postForm(`/rate/${token}`, { score: "good" })).status).toBe(200);
    const again = await postForm(`/rate/${token}`, { score: "bad" });
    expect(again.status).toBe(409);
    expect(await again.text()).toContain("already rated");

    const reopenedId = await addTicket(workspaceId, { status: "open" });
    const reopenedToken = await addRatingLink(workspaceId, reopenedId);
    expect(await (await callApi(`/rate/${reopenedToken}?score=good`)).text()).toContain("open again");
  });

  it("record one rating when two pass the already-rated check at the same moment", async () => {
    const { workspaceId } = await workspaceWithAdmin();
    const ticketId = await addTicket(workspaceId, { status: "closed" });
    const [before] = await db.select().from(tickets).where(eq(tickets.id, ticketId));
    // Both submits already passed ratingRefusal, as two requests at the same moment can.
    const first = await recordRating(env, db, workspaceId, ticketId, { score: "good", comment: "" }, new Date());
    const second = await recordRating(env, db, workspaceId, ticketId, { score: "bad", comment: "" }, new Date());
    expect([first, second]).toEqual([true, false]);

    const rated = await db
      .select()
      .from(messages)
      .where(and(eq(messages.ticketId, ticketId), eq(messages.event, "rated")));
    expect(rated.map((event) => event.ratingScore)).toEqual(["good"]);
    const [after] = await db.select().from(tickets).where(eq(tickets.id, ticketId));
    expect(after.messageCount).toBe(before.messageCount + 1);
  });

  it("tell the assignee about a Bad rating, with the comment when there is one", async () => {
    const { workspaceId } = await workspaceWithAdmin();
    const assignee = await addAgent(workspaceId);
    const ticketId = await addTicket(workspaceId, { status: "closed", assigneeAgentId: assignee.agentId, subject: "Export" });
    const ticket = await db.query.tickets.findFirst({ where: eq(tickets.id, ticketId) });
    expect(badRatingNotification(ticket!, "Marco Rossi", { score: "bad", comment: "" })).toEqual({
      agentId: assignee.agentId,
      kind: "rating_bad",
      ticketId,
      title: "Marco Rossi rated the conversation Bad",
      body: "Export",
    });
    expect(badRatingNotification(ticket!, "Marco Rossi", { score: "bad", comment: "Still broken" })?.body).toBe("Still broken");
    expect(badRatingNotification(ticket!, "Marco Rossi", { score: "good", comment: "" })).toBeNull();
  });

  it("refuse unknown and expired links", async () => {
    const { workspaceId } = await workspaceWithAdmin();
    const ticketId = await addTicket(workspaceId, { status: "closed" });
    const expired = await addRatingLink(workspaceId, ticketId, -1);
    expect((await callApi(`/rate/${expired}?score=good`)).status).toBe(404);
    expect((await postForm(`/rate/${expired}`, { score: "good" })).status).toBe(404);
    expect((await callApi("/rate/not-a-token?score=good")).status).toBe(404);
  });
});

describe("a customer's ratings", () => {
  async function ratingsOf(cookie: string, customerId: string): Promise<Response> {
    return callApi(`/customers/${customerId}/ratings`, withCookie(cookie));
  }

  it("list newest first, leaving out conversations in Trash", async () => {
    const { workspaceId, agentCookie } = await workspaceWithAdmin();
    const first = await addTicket(workspaceId, { status: "closed" });
    const ticket = await getFullTicket(db, workspaceId, first);
    const second = await addTicket(workspaceId, { status: "closed" });
    const trashed = await addTicket(workspaceId, { status: "closed" });
    // All three conversations belong to the first ticket's customer.
    await db.update(tickets).set({ customerId: ticket.customerId }).where(eq(tickets.id, second));
    await db.update(tickets).set({ customerId: ticket.customerId }).where(eq(tickets.id, trashed));
    await postForm(`/rate/${await addRatingLink(workspaceId, first)}`, { score: "good" });
    await postForm(`/rate/${await addRatingLink(workspaceId, second)}`, { score: "bad" });
    await postForm(`/rate/${await addRatingLink(workspaceId, trashed)}`, { score: "okay" });
    await db.update(tickets).set({ trashedAt: new Date().toISOString() }).where(eq(tickets.id, trashed));
    // Make the second rating the newer one, whatever the clock did.
    await db
      .update(messages)
      .set({ createdAt: new Date(Date.now() + 1000).toISOString() })
      .where(and(eq(messages.ticketId, second), eq(messages.event, "rated")));

    const response = await ratingsOf(agentCookie, ticket.customerId);
    expect(response.status).toBe(200);
    const ratings = (await response.json()) as CustomerRating[];
    expect(ratings.map((rating) => [rating.ticketId, rating.score])).toEqual([
      [second, "bad"],
      [first, "good"],
    ]);
  });

  it("need Work tickets, and stay in their own workspace", async () => {
    const { workspaceId } = await workspaceWithAdmin();
    const ticket = await getFullTicket(db, workspaceId, await addTicket(workspaceId));
    const writer = await addAgent(workspaceId, { roleId: "writers" });
    expect((await ratingsOf(await signInAs(writer), ticket.customerId)).status).toBe(403);

    const otherWorkspace = await addWorkspace();
    const outsider = await addAgent(otherWorkspace);
    expect((await ratingsOf(await signInAs(outsider), ticket.customerId)).status).toBe(404);
  });
});
