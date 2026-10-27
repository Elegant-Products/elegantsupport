import { env } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { DataExport, Id, Ticket } from "../src/shared/types";
import { crc32 } from "../src/shared/zip";
import { attachments, dataExports, jobs, messages, users } from "../src/worker/db/schema";
import { DATA_EXPORT_JOB, dataExportJob } from "../src/worker/domain/data-export-job";
import { sweepDataExports } from "../src/worker/domain/data-export";
import { newId } from "../src/worker/lib/ids";
import { dataExportArchiveKey, dataExportPiecesPrefix } from "../src/worker/lib/storage-keys";
import { API_KEY, turnOnAi } from "./support/ai-world";
import { addSavedReply, workspaceWithAdmin } from "./support/automation-world";
import { addKbArticle, addKbCategory } from "./support/knowledge-base-world";
import { addTag, addTicket, callApi, db, jsonRequest, withCookie } from "./support/world";
import { readZip } from "./support/zip-reader";

const NOW = new Date().toISOString();

function startExport(cookie: string): Promise<Response> {
  return callApi("/exports", jsonRequest("POST", {}, cookie));
}

async function exportsOf(cookie: string): Promise<DataExport[]> {
  const response = await callApi("/exports", withCookie(cookie));
  return (await response.json()) as DataExport[];
}

async function pendingExportJob(workspaceId: Id) {
  return db
    .select()
    .from(jobs)
    .where(and(eq(jobs.workspaceId, workspaceId), eq(jobs.kind, DATA_EXPORT_JOB), eq(jobs.status, "pending")))
    .get();
}

/** Runs the export's jobs one after another, as the cron would each minute, until it ends. Returns how many runs it took. */
async function runExportToTheEnd(workspaceId: Id): Promise<number> {
  let runs = 0;
  for (let job = await pendingExportJob(workspaceId); job; job = await pendingExportJob(workspaceId)) {
    await db.update(jobs).set({ status: "running", attempts: 1 }).where(eq(jobs.id, job.id));
    await dataExportJob(db, env, { ...job, attempts: 1 });
    await db.update(jobs).set({ status: "done" }).where(eq(jobs.id, job.id));
    runs += 1;
  }
  return runs;
}

async function downloadArchive(cookie: string, exportId: Id): Promise<Map<string, string>> {
  const response = await callApi(`/exports/${exportId}/download`, withCookie(cookie));
  expect(response.status).toBe(200);
  expect(response.headers.get("Content-Type")).toBe("application/zip");
  expect(response.headers.get("Content-Disposition")).toContain("attachment");
  return readZip(new Uint8Array(await response.arrayBuffer()));
}

/** A note with a file on the ticket, after its customer message. */
async function addNoteWithFile(workspaceId: Id, ticketId: Id): Promise<Id> {
  const messageId = newId("msg");
  await db.insert(messages).values({
    id: messageId,
    workspaceId,
    ticketId,
    kind: "note",
    authorId: "someone",
    authorName: "Sara",
    body: "Refunded the order, see the receipt.",
    event: null,
    eventTicketId: null,
    eventDetail: null,
    ratingScore: null,
    ratingComment: null,
    signature: null,
    createdAt: new Date(Date.parse(NOW) + 60_000).toISOString(),
  });
  const attachmentId = newId("at");
  await db.insert(attachments).values({
    id: attachmentId,
    workspaceId,
    messageId,
    fileName: "receipt.pdf",
    sizeBytes: 2048,
    contentType: "application/pdf",
    width: null,
    height: null,
    storageKey: `${workspaceId}/attachments/${attachmentId}`,
    createdAt: NOW,
  });
  return attachmentId;
}

describe("starting an export", () => {
  it("is for people who may export data: Admin can, Agent can't", async () => {
    const { adminCookie, agentCookie } = await workspaceWithAdmin();

    expect((await startExport(agentCookie)).status).toBe(403);
    expect((await callApi("/exports", withCookie(agentCookie))).status).toBe(403);

    const started = await startExport(adminCookie);
    expect(started.status).toBe(201);
    const dataExport = (await started.json()) as DataExport;
    expect(dataExport).toMatchObject({ status: "running", conversationsDone: 0, expiresAt: null });
    expect((await exportsOf(adminCookie)).map((listed) => listed.id)).toEqual([dataExport.id]);
  });

  it("runs one at a time", async () => {
    const { adminCookie } = await workspaceWithAdmin();
    expect((await startExport(adminCookie)).status).toBe(201);
    const second = await startExport(adminCookie);
    expect(second.status).toBe(409);
  });

  it("starts only one when two starts arrive together", async () => {
    const { adminCookie } = await workspaceWithAdmin();
    const responses = await Promise.all([startExport(adminCookie), startExport(adminCookie)]);
    const statuses = responses.map((response) => response.status).sort();
    expect(statuses).toEqual([201, 409]);
  });

  it("counts the conversations not in Trash", async () => {
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    await addTicket(workspaceId);
    await addTicket(workspaceId);
    const dataExport = (await (await startExport(adminCookie)).json()) as DataExport;
    expect(dataExport.conversationsTotal).toBe(2);
  });
});

describe("the archive", () => {
  it("holds every part of the workspace, conversations with every message and note, and no secrets", async () => {
    const { workspaceId, admin, adminCookie } = await workspaceWithAdmin();
    const tagId = await addTag(workspaceId);
    const ticketId = await addTicket(workspaceId, { tagIds: [tagId], body: "My checkout button is greyed out." });
    const attachmentId = await addNoteWithFile(workspaceId, ticketId);
    await addSavedReply(workspaceId, "We refund within 30 days.");
    const category = await addKbCategory(workspaceId);
    await addKbArticle(workspaceId, category.id, { title: "Install the plugin" });
    await turnOnAi(workspaceId);

    const dataExport = (await (await startExport(adminCookie)).json()) as DataExport;
    // Ten parts, at most four files a run: the job queued itself again and carried on.
    expect(await runExportToTheEnd(workspaceId)).toBeGreaterThan(1);

    const [finished] = await exportsOf(adminCookie);
    expect(finished).toMatchObject({ id: dataExport.id, status: "completed", conversationsDone: 1, error: null });
    expect(finished.sizeBytes).toBeGreaterThan(0);
    expect(finished.expiresAt).not.toBeNull();

    const files = await downloadArchive(adminCookie, dataExport.id);
    expect([...files.keys()]).toEqual([
      "README.txt",
      "workspace.json",
      "agents.json",
      "teams.json",
      "tags.json",
      "saved-replies.json",
      "help-centre/categories.json",
      "help-centre/articles/0001.json",
      "customers/0001.json",
      "conversations/0001.json",
    ]);

    const [conversation] = JSON.parse(files.get("conversations/0001.json") ?? "") as Ticket[];
    expect(conversation.id).toBe(ticketId);
    expect(conversation.tagIds).toEqual([tagId]);
    expect(conversation.messages.map((message) => message.kind)).toEqual(["customer", "note"]);
    expect(conversation.messages[0].body).toBe("My checkout button is greyed out.");
    expect(conversation.messages[1].attachments).toEqual([
      { id: attachmentId, fileName: "receipt.pdf", sizeBytes: 2048, contentType: "application/pdf", width: null, height: null },
    ]);
    expect(JSON.parse(files.get("help-centre/articles/0001.json") ?? "")).toMatchObject([{ title: "Install the plugin" }]);
    expect(JSON.parse(files.get("saved-replies.json") ?? "")).toMatchObject([{ body: "We refund within 30 days." }]);
    expect(JSON.parse(files.get("workspace.json") ?? "")).toMatchObject({ aiTeammate: { enabled: true, keyHint: API_KEY.slice(-4) } });
    expect(files.get("README.txt")).toContain("Files attached to messages are not in this archive.");

    // No password hash, no AI key, in any file.
    const user = await db.select().from(users).where(eq(users.id, admin.userId)).get();
    for (const text of files.values()) {
      expect(text).not.toContain(API_KEY);
      expect(text).not.toContain(user?.passwordHash ?? "no hash");
      expect(text).not.toContain("passwordHash");
    }

    // The pieces it was put together from are gone; the archive stays.
    const pieces = await env.FILES.list({ prefix: dataExportPiecesPrefix(workspaceId, dataExport.id) });
    expect(pieces.objects).toHaveLength(0);
    expect(await env.FILES.head(dataExportArchiveKey(workspaceId, dataExport.id))).not.toBeNull();
  });

  it("splits long conversations over numbered files, in the order of their numbers", async () => {
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    // 60 conversations of 170,000 characters: the first page of 50 passes the 8 million a file holds.
    const longBody = "Steps to reproduce. ".repeat(8500);
    const ticketIds: Id[] = [];
    for (let count = 0; count < 60; count += 1) {
      ticketIds.push(await addTicket(workspaceId, { body: longBody }));
    }
    const dataExport = (await (await startExport(adminCookie)).json()) as DataExport;
    await runExportToTheEnd(workspaceId);

    const files = await downloadArchive(adminCookie, dataExport.id);
    const first = JSON.parse(files.get("conversations/0001.json") ?? "") as Ticket[];
    const second = JSON.parse(files.get("conversations/0002.json") ?? "") as Ticket[];
    expect(first).toHaveLength(50);
    expect(second).toHaveLength(10);
    expect([...first, ...second].map((ticket) => ticket.id)).toEqual(ticketIds);
    expect((await exportsOf(adminCookie))[0].conversationsDone).toBe(60);
  });

  it("is downloadable only by its own workspace, and only once it is ready", async () => {
    const { adminCookie } = await workspaceWithAdmin();
    const other = await workspaceWithAdmin();
    const dataExport = (await (await startExport(adminCookie)).json()) as DataExport;

    expect((await callApi(`/exports/${dataExport.id}/download`, withCookie(adminCookie))).status).toBe(404);
    expect((await callApi(`/exports/${dataExport.id}/download`, withCookie(other.adminCookie))).status).toBe(404);
  });
});

describe("the sweep", () => {
  it("deletes an export and its archive once it has expired", async () => {
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    const dataExport = (await (await startExport(adminCookie)).json()) as DataExport;
    await runExportToTheEnd(workspaceId);
    await db
      .update(dataExports)
      .set({ expiresAt: new Date(Date.now() - 1000).toISOString() })
      .where(eq(dataExports.id, dataExport.id));

    expect(await exportsOf(adminCookie)).toEqual([]);
    expect((await callApi(`/exports/${dataExport.id}/download`, withCookie(adminCookie))).status).toBe(404);

    await sweepDataExports(env, db, new Date());
    expect(await db.select().from(dataExports).where(eq(dataExports.id, dataExport.id)).get()).toBeUndefined();
    expect(await env.FILES.head(dataExportArchiveKey(workspaceId, dataExport.id))).toBeNull();
  });

  it("ends an export whose job died, so another can start", async () => {
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    const dataExport = (await (await startExport(adminCookie)).json()) as DataExport;
    await db
      .update(jobs)
      .set({ status: "dead" })
      .where(and(eq(jobs.workspaceId, workspaceId), eq(jobs.kind, DATA_EXPORT_JOB)));

    await sweepDataExports(env, db, new Date());
    const [failed] = await exportsOf(adminCookie);
    expect(failed).toMatchObject({ id: dataExport.id, status: "failed", error: "The export stopped on an error on our side. Start it again." });
    expect((await startExport(adminCookie)).status).toBe(201);
  });
});

describe("the ZIP's CRC-32", () => {
  it("matches the standard check value", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });
});
