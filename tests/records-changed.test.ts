import { describe, expect, it } from "vitest";
import type { LiveEvent, SavedReply, Tag } from "../src/shared/types";
import { openLiveStream } from "./support/event-stream";
import { post, sendWithoutBody, signedInAs } from "./support/inbox-world";
import { callApi, jsonRequest } from "./support/world";

/** Changes to tags, saved replies and Trash tell every open dashboard which list to refresh. */

/** The live events published since the workspace began, read by replaying the stream from the start. */
async function liveEventsSoFar(cookie: string, count: number): Promise<LiveEvent[]> {
  const stream = await openLiveStream(cookie, "0");
  await stream.next("ready");
  const events: LiveEvent[] = [];
  for (let index = 0; index < count; index += 1) {
    events.push((await stream.next("live")).data as LiveEvent);
  }
  await stream.close();
  return events;
}

function recordsChanged(records: "tags" | "savedReplies" | "trash"): LiveEvent {
  return { type: "records_changed", records };
}

describe("records_changed live events", () => {
  it("follow a new tag, and the tag going to Trash, back, and away for good", async () => {
    const { cookie } = await signedInAs("admin");
    const tag = (await (await post("/tags", { name: "Billing", color: "amber" }, cookie)).json()) as Tag;
    expect((await sendWithoutBody("PUT", `/trash/tag/${tag.id}`, cookie)).status).toBe(204);
    expect((await sendWithoutBody("POST", `/trash/tag/${tag.id}/restore`, cookie)).status).toBe(204);
    expect((await sendWithoutBody("PUT", `/trash/tag/${tag.id}`, cookie)).status).toBe(204);
    expect((await sendWithoutBody("DELETE", `/trash/tag/${tag.id}`, cookie)).status).toBe(204);

    const trashAndTags = [recordsChanged("trash"), recordsChanged("tags")];
    expect(await liveEventsSoFar(cookie, 9)).toEqual([recordsChanged("tags"), ...trashAndTags, ...trashAndTags, ...trashAndTags, ...trashAndTags]);
  });

  it("follow saving a saved reply, new or changed", async () => {
    const { cookie } = await signedInAs();
    const saved = (await (await post("/saved-replies", { name: "Refund", body: "Refunded." }, cookie)).json()) as SavedReply;
    const changed = await callApi(`/saved-replies/${saved.id}`, jsonRequest("PUT", { name: "Refund", body: "Refunded today." }, cookie));
    expect(changed.status).toBe(200);
    expect(await liveEventsSoFar(cookie, 2)).toEqual([recordsChanged("savedReplies"), recordsChanged("savedReplies")]);
  });

  it("follow restoring a whole kind from Trash", async () => {
    const { cookie } = await signedInAs("admin");
    const restored = await sendWithoutBody("POST", "/trash/team/restore-all", cookie);
    expect(restored.status).toBe(200);
    expect(await liveEventsSoFar(cookie, 1)).toEqual([recordsChanged("trash")]);
  });
});
