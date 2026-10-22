import { env } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WebhookDelivery, WebhookEndpoint, WebhookEvent } from "../src/shared/types";
import { jobs, webhookDeliveries, webhookEndpoints } from "../src/worker/db/schema";
import { emitWebhookEvent } from "../src/worker/hooks/automations";
import { jobHandlers } from "../src/worker/jobs/handlers";
import { runDueJobs } from "../src/worker/jobs/run-jobs";
import { workspaceWithAdmin } from "./support/automation-world";
import { addTicket, callApi, db, jsonRequest, withCookie } from "./support/world";

/** Every outbound request in these tests is answered here; nothing leaves the test. */
interface SentRequest {
  url: string;
  headers: Headers;
  body: string;
}

function answerWebhooks(status: number | "unreachable"): SentRequest[] {
  const sent: SentRequest[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    sent.push({ url: request.url, headers: request.headers, body: await request.text() });
    if (status === "unreachable") {
      throw new TypeError("Network connection lost.");
    }
    return new Response('{"received":true}', { status });
  });
  return sent;
}

afterEach(() => {
  vi.restoreAllMocks();
});

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

async function createEndpoint(cookie: string, url: string, events: WebhookEvent[] = ["conversation.created"]): Promise<Response> {
  return callApi("/webhooks", jsonRequest("POST", { url, events }, cookie));
}

async function newEndpoint(cookie: string, events: WebhookEvent[] = ["conversation.created"]) {
  const url = `https://hooks.example.com/${crypto.randomUUID()}`;
  const response = await createEndpoint(cookie, url, events);
  expect(response.status).toBe(200);
  return (await response.json()) as { endpoint: WebhookEndpoint; secret: string };
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
  return [...signature].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

describe("webhook endpoints", () => {
  it("are created with a secret shown once, and listed with only its last four characters", async () => {
    const { adminCookie } = await workspaceWithAdmin();
    const { endpoint, secret } = await newEndpoint(adminCookie);
    expect(secret).toMatch(/^whsec_[0-9a-f]{48}$/);
    expect(endpoint).toMatchObject({ enabled: true, secretHint: secret.slice(-4), lastDelivery: null, trashedAt: null });
    const listed = (await (await callApi("/webhooks", withCookie(adminCookie))).json()) as WebhookEndpoint[];
    expect(listed).toEqual([endpoint]);
    expect(JSON.stringify(listed)).not.toContain(secret);
  });

  it("only send to public https addresses", async () => {
    const { adminCookie } = await workspaceWithAdmin();
    const refused = [
      "http://hooks.example.com/in",
      "https://localhost/in",
      "https://api.localhost/in",
      "https://127.0.0.1/in",
      "https://10.0.0.8/in",
      "https://172.20.1.1/in",
      "https://192.168.1.10/in",
      "https://169.254.169.254/latest/meta-data",
      "https://[::1]/in",
      "https://2130706433/in",
      "https://printer.local/in",
      "https://user:pass@hooks.example.com/in",
    ];
    for (const url of refused) {
      expect((await createEndpoint(adminCookie, url)).status, url).toBe(400);
    }
    expect((await createEndpoint(adminCookie, "https://203.0.113.10/in")).status).toBe(200);
  });

  it("need an event, and a URL no other endpoint uses", async () => {
    const { adminCookie } = await workspaceWithAdmin();
    expect((await createEndpoint(adminCookie, "https://hooks.example.com/a", [])).status).toBe(400);
    expect((await createEndpoint(adminCookie, "https://hooks.example.com/a")).status).toBe(200);
    expect((await createEndpoint(adminCookie, "https://hooks.example.com/a")).status).toBe(409);
    const unknownEvent = await callApi("/webhooks", jsonRequest("POST", { url: "https://hooks.example.com/b", events: ["ticket.exploded"] }, adminCookie));
    expect(unknownEvent.status).toBe(400);
  });

  it("change URL and events while keeping the secret, turn off and on, and roll the secret", async () => {
    const { adminCookie } = await workspaceWithAdmin();
    const { endpoint, secret } = await newEndpoint(adminCookie);
    const changed = await callApi(
      `/webhooks/${endpoint.id}`,
      jsonRequest("PUT", { url: "https://hooks.example.com/moved", events: ["customer.created"] }, adminCookie),
    );
    expect(await changed.json()).toMatchObject({ url: "https://hooks.example.com/moved", events: ["customer.created"], secretHint: secret.slice(-4) });
    const off = await callApi(`/webhooks/${endpoint.id}/enabled`, jsonRequest("PUT", { enabled: false }, adminCookie));
    expect(((await off.json()) as WebhookEndpoint).enabled).toBe(false);
    const rolled = (await (await callApi(`/webhooks/${endpoint.id}/secret`, jsonRequest("POST", {}, adminCookie))).json()) as {
      endpoint: WebhookEndpoint;
      secret: string;
    };
    expect(rolled.secret).not.toBe(secret);
    expect(rolled.endpoint.secretHint).toBe(rolled.secret.slice(-4));
  });

  it("can't be changed while in Trash", async () => {
    const { adminCookie } = await workspaceWithAdmin();
    const { endpoint } = await newEndpoint(adminCookie);
    await db.update(webhookEndpoints).set({ trashedAt: new Date().toISOString() }).where(eq(webhookEndpoints.id, endpoint.id));
    const response = await callApi(`/webhooks/${endpoint.id}/enabled`, jsonRequest("PUT", { enabled: false }, adminCookie));
    expect(response.status).toBe(409);
    expect(await (await callApi("/webhooks", withCookie(adminCookie))).json()).toEqual([]);
  });

  it("need Manage settings", async () => {
    const { agentCookie } = await workspaceWithAdmin();
    expect((await callApi("/webhooks", withCookie(agentCookie))).status).toBe(403);
    expect((await createEndpoint(agentCookie, "https://hooks.example.com/x")).status).toBe(403);
  });

  it("stay in their own workspace", async () => {
    const mine = await workspaceWithAdmin();
    const theirs = await workspaceWithAdmin();
    const { endpoint } = await newEndpoint(theirs.adminCookie);
    answerWebhooks(200);
    const delivery = (await (await callApi(`/webhooks/${endpoint.id}/test`, jsonRequest("POST", {}, theirs.adminCookie))).json()) as WebhookDelivery;

    expect(await (await callApi("/webhooks", withCookie(mine.adminCookie))).json()).toEqual([]);
    expect((await callApi(`/webhooks/${endpoint.id}/deliveries`, withCookie(mine.adminCookie))).status).toBe(404);
    expect((await callApi(`/webhooks/${endpoint.id}/test`, jsonRequest("POST", {}, mine.adminCookie))).status).toBe(404);
    expect((await callApi(`/webhooks/deliveries/${delivery.id}/resend`, jsonRequest("POST", {}, mine.adminCookie))).status).toBe(404);
    const takeOver = await callApi(
      `/webhooks/${endpoint.id}`,
      jsonRequest("PUT", { url: "https://evil.example.com", events: ["customer.created"] }, mine.adminCookie),
    );
    expect(takeOver.status).toBe(404);
  });
});

describe("webhook deliveries", () => {
  it("are signed with the endpoint's secret and a timestamp, and logged", async () => {
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    await addTicket(workspaceId, { subject: "Apple Pay missing" });
    const { endpoint, secret } = await newEndpoint(adminCookie, ["conversation.created", "conversation.rated"]);
    const sent = answerWebhooks(200);

    const response = await callApi(`/webhooks/${endpoint.id}/test`, jsonRequest("POST", {}, adminCookie));
    const delivery = (await response.json()) as WebhookDelivery;
    expect(delivery).toMatchObject({ endpointId: endpoint.id, event: "conversation.created", trigger: "test", succeeded: true, responseCode: 200 });

    const [request] = sent;
    expect(request.url).toBe(endpoint.url);
    expect(request.headers.get("ElegantSupport-Event")).toBe("conversation.created");
    expect(request.headers.get("ElegantSupport-Delivery")).toBe(delivery.id);
    const [timestampPart, signaturePart] = (request.headers.get("ElegantSupport-Signature") ?? "").split(",");
    const timestamp = timestampPart.replace("t=", "");
    expect(Math.abs(Number(timestamp) - Date.now() / 1000)).toBeLessThan(60);
    expect(signaturePart).toBe(`v1=${await hmacHex(secret, `${timestamp}.${request.body}`)}`);
    const body = JSON.parse(request.body);
    expect(body).toMatchObject({ type: "conversation.created", workspaceId, test: true });
    expect(body.data.conversation.subject).toBe("Apple Pay missing");

    const listed = (await (await callApi("/webhooks", withCookie(adminCookie))).json()) as WebhookEndpoint[];
    expect(listed[0].lastDelivery).toMatchObject({ succeeded: true, responseCode: 200 });
  });

  it("log an endpoint that can't be reached, and resend the same body", async () => {
    const { adminCookie } = await workspaceWithAdmin();
    const { endpoint } = await newEndpoint(adminCookie);
    answerWebhooks("unreachable");
    const failed = (await (await callApi(`/webhooks/${endpoint.id}/test`, jsonRequest("POST", {}, adminCookie))).json()) as WebhookDelivery;
    expect(failed).toMatchObject({ succeeded: false, responseCode: null, responseBody: "" });

    vi.restoreAllMocks();
    const sent = answerWebhooks(202);
    const resent = (await (await callApi(`/webhooks/deliveries/${failed.id}/resend`, jsonRequest("POST", {}, adminCookie))).json()) as WebhookDelivery;
    expect(resent).toMatchObject({ trigger: "resend", succeeded: true, responseCode: 202, requestBody: failed.requestBody });
    expect(sent[0].body).toBe(failed.requestBody);

    const log = (await (await callApi(`/webhooks/${endpoint.id}/deliveries`, withCookie(adminCookie))).json()) as WebhookDelivery[];
    expect(log.map((delivery) => delivery.id)).toEqual([resent.id, failed.id]);
  });

  it("keep each endpoint's newest 50", async () => {
    const { adminCookie } = await workspaceWithAdmin();
    const { endpoint } = await newEndpoint(adminCookie);
    const old = new Date(Date.now() - DAY_MS);
    for (let index = 0; index < 50; index += 1) {
      await db.insert(webhookDeliveries).values({
        id: `dlv_old_${endpoint.id}_${index}`,
        workspaceId: (await db.query.webhookEndpoints.findFirst({ where: eq(webhookEndpoints.id, endpoint.id) }))!.workspaceId,
        endpointId: endpoint.id,
        event: "conversation.created",
        trigger: "event",
        succeeded: true,
        responseCode: 200,
        durationMs: 10,
        requestBody: "{}",
        responseBody: "",
        at: new Date(old.getTime() + index * MINUTE_MS).toISOString(),
      });
    }
    answerWebhooks(200);
    await callApi(`/webhooks/${endpoint.id}/test`, jsonRequest("POST", {}, adminCookie));
    const log = (await (await callApi(`/webhooks/${endpoint.id}/deliveries`, withCookie(adminCookie))).json()) as WebhookDelivery[];
    expect(log).toHaveLength(50);
    expect(log.some((delivery) => delivery.id === `dlv_old_${endpoint.id}_0`)).toBe(false);
  });
});

describe("webhook events", () => {
  async function jobsOf(workspaceId: string) {
    return db
      .select()
      .from(jobs)
      .where(and(eq(jobs.workspaceId, workspaceId), eq(jobs.kind, "webhook.deliver")));
  }

  it("are queued for each enabled endpoint that wants them, and sent by the job", async () => {
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    const wanted = await newEndpoint(adminCookie, ["conversation.created"]);
    await newEndpoint(adminCookie, ["customer.created"]);
    const off = await newEndpoint(adminCookie, ["conversation.created"]);
    await callApi(`/webhooks/${off.endpoint.id}/enabled`, jsonRequest("PUT", { enabled: false }, adminCookie));

    await emitWebhookEvent(env, db, workspaceId, "conversation.created", { conversation: { id: "tk_1" } });
    expect(await jobsOf(workspaceId)).toHaveLength(1);

    const sent = answerWebhooks(200);
    await runDueJobs(db, env, jobHandlers, new Date());
    expect(sent.map((request) => request.url)).toEqual([wanted.endpoint.url]);
    expect(JSON.parse(sent[0].body)).toMatchObject({ type: "conversation.created", test: false, data: { conversation: { id: "tk_1" } } });
    expect((await jobsOf(workspaceId))[0].status).toBe("done");
  });

  it("are retried, and an endpoint that fails 5 events in a row is turned off", async () => {
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    const { endpoint } = await newEndpoint(adminCookie, ["customer.created"]);
    answerWebhooks(500);
    for (let event = 0; event < 5; event += 1) {
      await emitWebhookEvent(env, db, workspaceId, "customer.created", { customer: { id: `cu_${event}` } });
    }
    let now = new Date(Date.now() + MINUTE_MS);
    // Each event is tried six times, then gives up.
    for (let round = 0; round < 6; round += 1) {
      await runDueJobs(db, env, jobHandlers, now);
      now = new Date(now.getTime() + DAY_MS);
    }
    const queued = await jobsOf(workspaceId);
    expect(queued.map((job) => job.status)).toEqual(["dead", "dead", "dead", "dead", "dead"]);
    expect(queued[0].lastError).toBe("The endpoint answered HTTP 500.");
    const row = await db.query.webhookEndpoints.findFirst({ where: eq(webhookEndpoints.id, endpoint.id) });
    expect(row).toMatchObject({ enabled: false, failedEventsInRow: 5 });

    const backOn = await callApi(`/webhooks/${endpoint.id}/enabled`, jsonRequest("PUT", { enabled: true }, adminCookie));
    expect(((await backOn.json()) as WebhookEndpoint).enabled).toBe(true);
    const reset = await db.query.webhookEndpoints.findFirst({ where: eq(webhookEndpoints.id, endpoint.id) });
    expect(reset?.failedEventsInRow).toBe(0);
  });

  it("are dropped for an endpoint turned off after the event", async () => {
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    const { endpoint } = await newEndpoint(adminCookie, ["customer.created"]);
    await emitWebhookEvent(env, db, workspaceId, "customer.created", { customer: { id: "cu_1" } });
    await callApi(`/webhooks/${endpoint.id}/enabled`, jsonRequest("PUT", { enabled: false }, adminCookie));
    const sent = answerWebhooks(200);
    await runDueJobs(db, env, jobHandlers, new Date());
    expect(sent).toHaveLength(0);
    expect((await jobsOf(workspaceId))[0].status).toBe("done");
  });
});
