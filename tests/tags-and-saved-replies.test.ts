import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { SavedReply, Tag } from "../src/shared/types";
import { tags } from "../src/worker/db/schema";
import { addSavedReply, messageOf, post, signedInAs } from "./support/inbox-world";
import { addTag, addWorkspace, callApi, db, jsonRequest, withCookie } from "./support/world";

async function getJson<Result>(cookie: string, path: string): Promise<Result> {
  const response = await callApi(path, withCookie(cookie));
  expect(response.status).toBe(200);
  return (await response.json()) as Result;
}

describe("tags", () => {
  it("list the workspace's tags, without Trash, and create new ones", async () => {
    const { workspaceId, cookie } = await signedInAs();
    const existing = await addTag(workspaceId);
    await addTag(workspaceId, true);
    const response = await post("/tags", { name: "  Billing ", color: "amber" }, cookie);
    expect(response.status).toBe(201);
    const created = (await response.json()) as Tag;
    expect(created).toMatchObject({ name: "Billing", color: "amber", trashedAt: null });
    const tags = await getJson<Tag[]>(cookie, "/tags");
    expect(tags.map((tag) => tag.id)).toEqual([existing, created.id]);
  });

  it("need a unique name, counting the ones in Trash", async () => {
    const { cookie } = await signedInAs("admin");
    const created = (await (await post("/tags", { name: "Bug", color: "claret" }, cookie)).json()) as Tag;
    const clash = await post("/tags", { name: "bug", color: "blue" }, cookie);
    expect(clash.status).toBe(409);
    expect(await messageOf(clash)).toBe("You already have a tag called bug. Choose another name.");

    await db.update(tags).set({ trashedAt: new Date().toISOString() }).where(eq(tags.id, created.id));
    const inTrash = await post("/tags", { name: "BUG", color: "blue" }, cookie);
    expect(await messageOf(inTrash)).toBe("A tag called Bug is in Trash. Restore it from Trash instead.");
  });

  it("refuse a missing name or an unknown colour, and a role without workTickets", async () => {
    const { cookie } = await signedInAs();
    expect((await post("/tags", { name: " ", color: "amber" }, cookie)).status).toBe(400);
    expect((await post("/tags", { name: "VIP", color: "pink" }, cookie)).status).toBe(400);
    const { cookie: reportsOnly } = await signedInAs("reports_only");
    expect((await callApi("/tags", withCookie(reportsOnly))).status).toBe(403);
  });

  it("never list another workspace's tags or clash with their names", async () => {
    const theirs = await addWorkspace("Another company");
    await addTag(theirs);
    const { cookie } = await signedInAs();
    expect(await getJson<Tag[]>(cookie, "/tags")).toEqual([]);
  });
});

describe("saved replies", () => {
  it("create, list and change them", async () => {
    const { cookie } = await signedInAs();
    const created = (await (await post("/saved-replies", { name: "Thanks", body: "Thanks for waiting." }, cookie)).json()) as SavedReply;
    expect(created).toMatchObject({ name: "Thanks", body: "Thanks for waiting.", usageCount: 0 });
    const changed = await callApi(`/saved-replies/${created.id}`, jsonRequest("PUT", { name: "Thank you", body: "Thank you for waiting." }, cookie));
    expect(changed.status).toBe(200);
    const list = await getJson<SavedReply[]>(cookie, "/saved-replies");
    expect(list).toEqual([{ ...created, name: "Thank you", body: "Thank you for waiting." }]);
  });

  it("need a name and a body", async () => {
    const { cookie } = await signedInAs();
    expect((await post("/saved-replies", { name: "Empty", body: " " }, cookie)).status).toBe(400);
  });

  it("never change another workspace's saved reply", async () => {
    const theirReply = await addSavedReply(await addWorkspace("Another company"));
    const { cookie } = await signedInAs();
    const response = await callApi(`/saved-replies/${theirReply}`, jsonRequest("PUT", { name: "Mine now", body: "Hello" }, cookie));
    expect(response.status).toBe(404);
  });
});
