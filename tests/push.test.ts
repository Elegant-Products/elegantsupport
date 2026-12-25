import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PushDevice, PushDeviceInput } from "../src/shared/types";
import { agents, pushDevices } from "../src/worker/db/schema";
import { notifyAgent } from "../src/worker/hooks/realtime";
import { toBase64Url } from "../src/worker/lib/web-push";
import { addAgent, addTicket, addWorkspace, callApi, db, jsonRequest, signInAs, withCookie } from "./support/world";

/** A device the way a browser describes itself: a push address and its own keys. */
async function browserDevice(endpoint = "https://push.example.com/send/abc"): Promise<PushDeviceInput> {
  const keys = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const publicKey = new Uint8Array((await crypto.subtle.exportKey("raw", keys.publicKey)) as ArrayBuffer);
  return { endpoint, p256dh: toBase64Url(publicKey), auth: toBase64Url(crypto.getRandomValues(new Uint8Array(16))), label: "Chrome on macOS" };
}

async function register(cookie: string, device: PushDeviceInput): Promise<PushDevice> {
  const response = await callApi("/push/devices", jsonRequest("POST", device, cookie));
  expect(response.status).toBe(200);
  return (await response.json()) as PushDevice;
}

async function listDevices(cookie: string): Promise<PushDevice[]> {
  return (await (await callApi("/push/devices", withCookie(cookie))).json()) as PushDevice[];
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("push devices", () => {
  it("gives the same public key every time", async () => {
    const workspaceId = await addWorkspace();
    const cookie = await signInAs(await addAgent(workspaceId));
    const first = (await (await callApi("/push/key", withCookie(cookie))).json()) as { publicKey: string };
    const second = (await (await callApi("/push/key", withCookie(cookie))).json()) as { publicKey: string };
    expect(first.publicKey).toMatch(/^[A-Za-z0-9_-]{87}$/);
    expect(second.publicKey).toBe(first.publicKey);
  });

  it("keeps one device per browser, refreshed when it registers again, and lists only the agent's own", async () => {
    const workspaceId = await addWorkspace();
    const cookie = await signInAs(await addAgent(workspaceId));
    const teammateCookie = await signInAs(await addAgent(workspaceId));
    const device = await browserDevice();

    const first = await register(cookie, device);
    const again = await register(cookie, { ...(await browserDevice(device.endpoint)), label: "Chrome on Windows" });
    expect(again.id).toBe(first.id);
    expect(await listDevices(cookie)).toEqual([again]);
    expect(again.label).toBe("Chrome on Windows");
    expect(await listDevices(teammateCookie)).toEqual([]);

    expect((await callApi(`/push/devices/${first.id}`, jsonRequest("DELETE", {}, teammateCookie))).status).toBe(404);
    expect((await callApi(`/push/devices/${first.id}`, jsonRequest("DELETE", {}, cookie))).status).toBe(204);
    expect(await listDevices(cookie)).toEqual([]);
  });

  it("takes the mobile app's push token, and refuses a browser's address without its keys", async () => {
    const workspaceId = await addWorkspace();
    const cookie = await signInAs(await addAgent(workspaceId));
    const phone = await register(cookie, { endpoint: "ExponentPushToken[abc123]", p256dh: null, auth: null, label: "iPhone app" });
    expect(await listDevices(cookie)).toEqual([phone]);
    const browserWithoutKeys = { endpoint: "https://push.example.com/send/abc", p256dh: null, auth: null, label: "Chrome on macOS" };
    expect((await callApi("/push/devices", jsonRequest("POST", browserWithoutKeys, cookie))).status).toBe(422);
  });

  it("refuses an address that isn't a browser's push address", async () => {
    const workspaceId = await addWorkspace();
    const cookie = await signInAs(await addAgent(workspaceId));
    const device = await browserDevice("http://push.example.com/send/abc");
    expect((await callApi("/push/devices", jsonRequest("POST", device, cookie))).status).toBe(422);
  });
});

describe("notifyAgent with push", () => {
  it("sends an encrypted, signed push to each device, and forgets a device the push service no longer knows", async () => {
    const workspaceId = await addWorkspace();
    const me = await addAgent(workspaceId);
    await db.update(agents).set({ availability: "online" }).where(eq(agents.id, me.agentId));
    const cookie = await signInAs(me);
    const device = await register(cookie, await browserDevice());
    const ticketId = await addTicket(workspaceId);

    const pushes: Request[] = [];
    let answer = 201;
    const realFetch = globalThis.fetch;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const request = new Request(input, init);
      if (request.url !== device.endpoint) {
        return realFetch(input, init);
      }
      pushes.push(request);
      return new Response(null, { status: answer });
    });

    const notification = { agentId: me.agentId, kind: "customer_message" as const, ticketId, title: "Marco replied", body: "Thanks!" };
    await notifyAgent(env, db, workspaceId, notification);
    expect(pushes.length).toBe(1);
    expect(pushes[0].headers.get("Content-Encoding")).toBe("aes128gcm");
    expect(pushes[0].headers.get("Authorization")).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/);

    answer = 410;
    await notifyAgent(env, db, workspaceId, notification);
    expect(pushes.length).toBe(2);
    expect(await db.select().from(pushDevices).where(eq(pushDevices.id, device.id))).toEqual([]);
  });
});

describe("push to the mobile app", () => {
  it("goes through Expo's push service, and a phone without the app any more is forgotten", async () => {
    const workspaceId = await addWorkspace();
    const me = await addAgent(workspaceId);
    await db.update(agents).set({ availability: "online" }).where(eq(agents.id, me.agentId));
    const cookie = await signInAs(me);
    const phone = await register(cookie, { endpoint: "ExponentPushToken[abc123]", p256dh: null, auth: null, label: "iPhone app" });
    const ticketId = await addTicket(workspaceId);

    const sent: unknown[] = [];
    let answer: unknown = { data: { status: "ok", id: "1" } };
    const realFetch = globalThis.fetch;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const request = new Request(input, init);
      if (request.url !== "https://exp.host/--/api/v2/push/send") {
        return realFetch(input, init);
      }
      sent.push(await request.json());
      return Response.json(answer);
    });

    const notification = { agentId: me.agentId, kind: "customer_message" as const, ticketId, title: "Marco replied", body: "Thanks!" };
    await notifyAgent(env, db, workspaceId, notification);
    expect(sent).toEqual([expect.objectContaining({ to: phone.endpoint, title: "Marco replied", body: "Thanks!", data: { ticketId } })]);

    answer = { data: { status: "error", message: "not registered", details: { error: "DeviceNotRegistered" } } };
    await notifyAgent(env, db, workspaceId, notification);
    expect(await listDevices(cookie)).toEqual([]);
  });
});

describe("test pushes", () => {
  it("sends a test to the agent's own device only, and removes a device the push service no longer knows", async () => {
    const workspaceId = await addWorkspace();
    const cookie = await signInAs(await addAgent(workspaceId));
    const teammateCookie = await signInAs(await addAgent(workspaceId));
    const device = await register(cookie, await browserDevice());

    let pushes = 0;
    let answer = 201;
    const realFetch = globalThis.fetch;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const request = new Request(input, init);
      if (request.url !== device.endpoint) {
        return realFetch(input, init);
      }
      pushes += 1;
      return new Response(null, { status: answer });
    });
    const message = { title: "Test notification", body: "Push works on Chrome on macOS." };
    const sendTest = (asCookie: string) => callApi(`/push/devices/${device.id}/test`, jsonRequest("POST", message, asCookie));

    expect((await sendTest(teammateCookie)).status).toBe(404);
    expect(pushes).toBe(0);

    expect((await sendTest(cookie)).status).toBe(204);
    expect(pushes).toBe(1);

    answer = 500;
    expect((await sendTest(cookie)).status).toBe(502);
    expect(await listDevices(cookie)).toHaveLength(1);

    answer = 410;
    expect((await sendTest(cookie)).status).toBe(410);
    expect(await listDevices(cookie)).toEqual([]);
  });
});
