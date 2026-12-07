import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { outbox } from "../src/worker/db/schema";
import { addAgentMessage } from "../src/worker/domain/replies";
import { getFullTicket } from "../src/worker/domain/ticket-records";
import { jobHandlers } from "../src/worker/jobs/handlers";
import { runDueJobs } from "../src/worker/jobs/run-jobs";
import { memberFor } from "./support/email-world";
import { addAgent, addTicket, addWorkspace, db } from "./support/world";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("a deployed install without a Postmark token", () => {
  it("marks a reply Not delivered instead of keeping it in the outbox", async () => {
    // As in the build that is deployed, where the outbox is hidden. The tests set no Postmark token.
    vi.stubEnv("DEV", false);
    const workspaceId = await addWorkspace();
    const member = await memberFor(await addAgent(workspaceId));
    const ticketId = await addTicket(workspaceId);
    const reply = await addAgentMessage(env, db, member, ticketId, { kind: "reply", body: "Here's the fix.", attachmentIds: [] }, new Date());
    await runDueJobs(db, env, jobHandlers, new Date());

    const saved = (await getFullTicket(db, workspaceId, ticketId)).messages.find((message) => message.id === reply.id);
    expect(saved?.delivery).toEqual({ status: "failed", problem: "Email isn't set up" });
    expect(await db.select().from(outbox).where(eq(outbox.workspaceId, workspaceId))).toHaveLength(0);
  });
});
