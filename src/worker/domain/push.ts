import { and, asc, eq } from "drizzle-orm";
import type { Id, PushDevice, PushDeviceInput, PushTestMessage } from "../../shared/types";
import type { Db } from "../db/client";
import { pushDevices, pushKeys } from "../db/schema";
import type { SignedInMember } from "../env";
import { isAppPushToken, sendAppPush } from "../lib/app-push";
import { appOrigin } from "../lib/app-url";
import { notFound, RequestError } from "../lib/errors";
import { newId } from "../lib/ids";
import { decryptSecret, encryptSecret } from "../lib/secret-box";
import { isoTime } from "../lib/time";
import { generateVapidKeys, importVapidPrivateKey, sendPush, type PushResult, type VapidSigner } from "../lib/web-push";

/**
 * Push notifications: the devices each agent turned push on for, the install's own
 * key pair, and sending one notification to every device of an agent. Which
 * notifications go out as push is the agent's choice in Settings → Notifications
 * (shared/notification-preferences.ts); hooks/realtime.ts → notifyAgent sends them.
 */

/** The private key is encrypted for this use only, so it can't be swapped for another stored secret. */
const PRIVATE_KEY_CONTEXT = "push-keys";

type PushDeviceRow = typeof pushDevices.$inferSelect;

function toPushDevice(row: PushDeviceRow): PushDevice {
  return { id: row.id, label: row.label, endpoint: row.endpoint, createdAt: row.createdAt, lastUsedAt: row.lastUsedAt };
}

/** The install's key pair, made and saved the first time anyone needs it. */
async function loadOrCreateKeys(env: Env, db: Db): Promise<typeof pushKeys.$inferSelect> {
  const saved = await db.select().from(pushKeys).get();
  if (saved) {
    return saved;
  }
  const keys = await generateVapidKeys();
  const privateKey = await encryptSecret(env.SETTINGS_ENCRYPTION_KEY, keys.privateKeyJwk, PRIVATE_KEY_CONTEXT);
  // Two first requests at once each make a pair; the first saved wins and both read it back.
  await db
    .insert(pushKeys)
    .values({ id: 1, publicKey: keys.publicKey, privateKey, createdAt: isoTime(new Date()) })
    .onConflictDoNothing();
  const winner = await db.select().from(pushKeys).get();
  if (!winner) {
    throw new Error("The push key pair wasn't saved.");
  }
  return winner;
}

/** The public key a browser subscribes with. */
export async function getPushPublicKey(env: Env, db: Db): Promise<string> {
  const keys = await loadOrCreateKeys(env, db);
  return keys.publicKey;
}

export async function listPushDevices(db: Db, member: SignedInMember): Promise<PushDevice[]> {
  const rows = await db
    .select()
    .from(pushDevices)
    .where(and(eq(pushDevices.workspaceId, member.workspace.id), eq(pushDevices.agentId, member.agent.id)))
    .orderBy(asc(pushDevices.createdAt));
  return rows.map(toPushDevice);
}

/** A browser gives an https address with its keys; the mobile app gives its push token alone. */
function isPushAddress(input: PushDeviceInput): boolean {
  if (isAppPushToken(input.endpoint)) {
    return true;
  }
  return URL.canParse(input.endpoint) && input.endpoint.startsWith("https://") && input.p256dh !== null && input.auth !== null;
}

/** Turns push on for the browser or app that asks. Asking again from the same one refreshes its keys and label. */
export async function registerPushDevice(db: Db, member: SignedInMember, input: PushDeviceInput, now: Date): Promise<PushDevice> {
  if (!isPushAddress(input)) {
    throw new RequestError(422, "That push address isn't one a browser or the mobile app would give.");
  }
  const time = isoTime(now);
  const [row] = await db
    .insert(pushDevices)
    .values({
      id: newId("pd"),
      workspaceId: member.workspace.id,
      agentId: member.agent.id,
      endpoint: input.endpoint,
      p256dh: input.p256dh,
      auth: input.auth,
      label: input.label,
      createdAt: time,
      lastUsedAt: time,
    })
    .onConflictDoUpdate({
      target: [pushDevices.agentId, pushDevices.endpoint],
      set: { p256dh: input.p256dh, auth: input.auth, label: input.label, lastUsedAt: time },
    })
    .returning();
  return toPushDevice(row);
}

export async function removePushDevice(db: Db, member: SignedInMember, deviceId: Id): Promise<void> {
  const deleted = await db
    .delete(pushDevices)
    .where(and(eq(pushDevices.workspaceId, member.workspace.id), eq(pushDevices.agentId, member.agent.id), eq(pushDevices.id, deviceId)))
    .returning({ id: pushDevices.id });
  if (deleted.length === 0) {
    throw notFound("Device");
  }
}

async function loadSigner(env: Env, db: Db): Promise<VapidSigner> {
  const keys = await loadOrCreateKeys(env, db);
  const privateKeyJwk = await decryptSecret(env.SETTINGS_ENCRYPTION_KEY, keys.privateKey, PRIVATE_KEY_CONTEXT);
  return { publicKey: keys.publicKey, privateKey: await importVapidPrivateKey(privateKeyJwk), subject: appOrigin(env) };
}

/** What the service worker (public/sw.js) and the mobile app get: enough to show the notification and open the ticket. A test has no ticket. */
export interface PushMessage {
  title: string;
  body: string;
  ticketId: Id | null;
}

/**
 * Sends the message to every device the agent turned push on for. A device the push
 * service no longer knows is forgotten. Push never fails the action that caused it:
 * problems are logged, and the bell and email still go out.
 */
export async function pushToAgent(env: Env, db: Db, workspaceId: Id, agentId: Id, message: PushMessage): Promise<void> {
  try {
    const devices = await db
      .select()
      .from(pushDevices)
      .where(and(eq(pushDevices.workspaceId, workspaceId), eq(pushDevices.agentId, agentId)));
    if (devices.length === 0) {
      return;
    }
    const signer = await loadSigner(env, db);
    const now = new Date();
    await Promise.all(devices.map((device) => pushToDevice(db, device, message, signer, now)));
  } catch (error) {
    console.error("Elegant Support couldn't send push notifications", error);
  }
}

/** Web push to a browser; Expo's push service to the mobile app, which has no keys. */
async function sendToDevice(device: PushDeviceRow, message: PushMessage, signer: VapidSigner, now: Date): Promise<PushResult> {
  if (device.p256dh === null || device.auth === null) {
    return sendAppPush(device.endpoint, message);
  }
  return sendPush({ endpoint: device.endpoint, p256dh: device.p256dh, auth: device.auth }, message, signer, now);
}

async function pushToDevice(db: Db, device: PushDeviceRow, message: PushMessage, signer: VapidSigner, now: Date): Promise<PushResult> {
  const result = await sendToDevice(device, message, signer, now);
  if (result === "gone") {
    await db.delete(pushDevices).where(eq(pushDevices.id, device.id));
  }
  if (result === "sent") {
    await db
      .update(pushDevices)
      .set({ lastUsedAt: isoTime(now) })
      .where(eq(pushDevices.id, device.id));
  }
  return result;
}

/**
 * Sends a test notification to one of the agent's own devices, so they can see push
 * reaches it. Unlike a real notification, a test that doesn't go out is an error the
 * agent sees.
 */
export async function sendTestPush(env: Env, db: Db, member: SignedInMember, deviceId: Id, test: PushTestMessage): Promise<void> {
  const device = await db
    .select()
    .from(pushDevices)
    .where(and(eq(pushDevices.workspaceId, member.workspace.id), eq(pushDevices.agentId, member.agent.id), eq(pushDevices.id, deviceId)))
    .get();
  if (!device) {
    throw notFound("Device");
  }
  const signer = await loadSigner(env, db);
  const message = { title: test.title, body: test.body, ticketId: null };
  const result = await pushToDevice(db, device, message, signer, new Date());
  if (result === "gone") {
    throw new RequestError(410, "This device stopped getting push, so it's been removed. Turn push on again from it.");
  }
  if (result === "failed") {
    throw new RequestError(502, "The push service didn't take the test. Try again in a moment.");
  }
}
