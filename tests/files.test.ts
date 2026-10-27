import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { MAX_ATTACHMENT_BYTES } from "../src/shared/attachments";
import type { Attachment, OutboxEmail } from "../src/shared/types";
import { outbox } from "../src/worker/db/schema";
import { deleteOldOutboxEmail, sendEmail } from "../src/worker/email/send";
import { tinyPng } from "./support/email-world";
import { addAgent, addWorkspace, callApi, db, signInAs, withCookie } from "./support/world";

async function signedInAgent(roleId = "agent") {
  const workspaceId = await addWorkspace();
  const agent = await addAgent(workspaceId, { roleId });
  const cookie = await signInAs(agent);
  return { workspaceId, agent, cookie };
}

function upload(path: string, cookie: string, file: File): Promise<Response> {
  const form = new FormData();
  form.append("file", file);
  return callApi(path, { method: "POST", headers: { Cookie: cookie, Origin: "https://helpdesk.example.com" }, body: form });
}

async function messageOf(response: Response): Promise<string> {
  return ((await response.json()) as { message: string }).message;
}

describe("attachments", () => {
  it("upload, then download only for members of the workspace, as a download", async () => {
    const { cookie } = await signedInAgent();
    const response = await upload("/attachments", cookie, new File([tinyPng()], "it's (final) ünïcode.png", { type: "image/png" }));
    expect(response.status).toBe(201);
    const attachment = (await response.json()) as Attachment;
    expect(attachment).toMatchObject({ fileName: "it's (final) ünïcode.png", contentType: "image/png", width: 1, height: 1, sizeBytes: tinyPng().byteLength });

    const file = await callApi(`/attachments/${attachment.id}`, withCookie(cookie));
    expect(file.status).toBe(200);
    expect(file.headers.get("Content-Type")).toBe("image/png");
    expect(file.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(file.headers.get("Content-Disposition")).toBe(
      `attachment; filename="it's (final) _n_code.png"; filename*=UTF-8''it%27s%20%28final%29%20%C3%BCn%C3%AFcode.png`,
    );
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(tinyPng());

    const stranger = await signedInAgent();
    expect((await callApi(`/attachments/${attachment.id}`, withCookie(stranger.cookie))).status).toBe(404);
    expect((await callApi(`/attachments/${attachment.id}`)).status).toBe(401);
  });

  it("refuse programs and files over the limit, and members who can't work tickets", async () => {
    const { cookie } = await signedInAgent();
    const program = await upload("/attachments", cookie, new File(["MZ"], "setup.exe", { type: "application/octet-stream" }));
    expect(program.status).toBe(415);
    expect(await messageOf(program)).toBe("setup.exe is a program, and programs can't be attached.");
    const big = await upload("/attachments", cookie, new File([new Uint8Array(MAX_ATTACHMENT_BYTES + 1)], "huge.log", { type: "text/plain" }));
    expect(big.status).toBe(413);
    expect(await messageOf(big)).toBe("huge.log is over the 20 MB limit.");

    // "writers" can edit the knowledge base but can't work tickets.
    const writer = await signedInAgent("writers");
    expect((await upload("/attachments", writer.cookie, new File(["hi"], "a.txt", { type: "text/plain" }))).status).toBe(403);
  });
});

describe("images", () => {
  it("upload to a public address that needs no sign-in", async () => {
    const { workspaceId, cookie } = await signedInAgent();
    const response = await upload("/images", cookie, new File([tinyPng()], "logo.png", { type: "image/png" }));
    expect(response.status).toBe(201);
    const { url } = (await response.json()) as { url: string };
    expect(url.startsWith(`https://helpdesk.example.com/api/images/${workspaceId}/img_`)).toBe(true);
    const image = await callApi(new URL(url).pathname.replace("/api", ""));
    expect(image.status).toBe(200);
    expect(image.headers.get("Content-Type")).toBe("image/png");
    expect(image.headers.get("Cache-Control")).toContain("immutable");
    expect((await callApi(`/images/${workspaceId}/img_missing.png`)).status).toBe(404);
  });

  it("refuse SVG, and files that only claim to be images", async () => {
    const { cookie } = await signedInAgent();
    const svg = await upload("/images", cookie, new File(["<svg onload='alert(1)'/>"], "x.svg", { type: "image/svg+xml" }));
    expect(svg.status).toBe(415);
    expect(await messageOf(svg)).toBe("That file isn't an image we accept. Upload a PNG, JPG, GIF or WebP.");
    const fake = await upload("/images", cookie, new File(["<html>"], "x.png", { type: "image/png" }));
    expect(fake.status).toBe(415);
    expect((await upload("/images", "", new File([tinyPng()], "a.png", { type: "image/png" }))).status).toBe(401);
  });
});

describe("the dev outbox", () => {
  it("lists kept email for a signed-in member during development", async () => {
    const { cookie } = await signedInAgent();
    const response = await callApi("/dev/outbox", withCookie(cookie));
    expect(response.status).toBe(200);
    expect(Array.isArray((await response.json()) as OutboxEmail[])).toBe(true);
    expect((await callApi("/dev/outbox")).status).toBe(401);
  });

  it("keeps email for a day: it holds working links", async () => {
    const workspaceId = await addWorkspace();
    const sentAt = new Date();
    const email = {
      workspaceId,
      from: "a@example.com",
      to: "b@example.com",
      replyTo: null,
      subject: "Hi",
      text: "Hi",
      html: null,
      headers: {},
      attachments: [],
    };
    await sendEmail(env, db, email, sentAt);
    const kept = () => db.select().from(outbox).where(eq(outbox.workspaceId, workspaceId));

    await deleteOldOutboxEmail(db, new Date(sentAt.getTime() + 23 * 60 * 60_000));
    expect(await kept()).toHaveLength(1);
    await deleteOldOutboxEmail(db, new Date(sentAt.getTime() + 24 * 60 * 60_000));
    expect(await kept()).toHaveLength(0);
  });
});
