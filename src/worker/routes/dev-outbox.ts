import { Hono } from "hono";
import { listOutbox } from "../email/send";
import type { AppEnv } from "../env";
import { notFound } from "../lib/errors";
import { isDevelopment } from "../lib/development";

/**
 * The outbox: mail kept instead of sent while no Postmark token is set. Development
 * only; the deployed build answers 404, since the outbox holds every workspace's mail,
 * password reset links included.
 */
export const devOutboxRoutes = new Hono<AppEnv>();

devOutboxRoutes.get("/dev/outbox", async (context) => {
  if (!isDevelopment()) {
    throw notFound("page");
  }
  return context.json(await listOutbox(context.var.db));
});
