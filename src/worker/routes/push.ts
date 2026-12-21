import { Hono } from "hono";
import { z } from "zod";
import { requireSession } from "../auth/middleware";
import { getPushPublicKey, listPushDevices, registerPushDevice, removePushDevice } from "../domain/push";
import type { AppEnv } from "../env";
import { jsonBody } from "../lib/validation";

/**
 * The signed-in agent's push devices: Settings → You → Notifications. Only a
 * dashboard session turns push on for its own browser, so an API key can't.
 */
export const pushRoutes = new Hono<AppEnv>();

const deviceSchema = z.object({
  endpoint: z.url().max(2000),
  p256dh: z.string().min(1).max(200),
  auth: z.string().min(1).max(100),
  label: z.string().trim().min(1).max(80),
});

pushRoutes.get("/push/key", requireSession, async (context) => {
  return context.json({ publicKey: await getPushPublicKey(context.env, context.var.db) });
});

pushRoutes.get("/push/devices", requireSession, async (context) => {
  return context.json(await listPushDevices(context.var.db, context.var.member));
});

pushRoutes.post("/push/devices", requireSession, jsonBody(deviceSchema), async (context) => {
  return context.json(await registerPushDevice(context.var.db, context.var.member, context.req.valid("json"), new Date()));
});

pushRoutes.delete("/push/devices/:deviceId", requireSession, async (context) => {
  await removePushDevice(context.var.db, context.var.member, context.req.param("deviceId"));
  return context.body(null, 204);
});
