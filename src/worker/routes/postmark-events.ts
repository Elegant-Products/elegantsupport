import { Hono } from "hono";
import { basicAuth } from "hono/basic-auth";
import { timingSafeEqual } from "hono/utils/buffer";
import { z } from "zod";
import { recordPostmarkEvent, type PostmarkDeliveryEvent } from "../domain/email-delivery";
import type { AppEnv } from "../env";
import { RequestError } from "../lib/errors";
import { jsonBody } from "../lib/validation";

/**
 * Postmark's bounce and spam complaint webhooks, at POST /api/email/postmark-events. A
 * reply that bounces for good, or that the customer reports as spam, shows "Not
 * delivered" in its thread (domain/email-delivery.ts).
 *
 * Postmark doesn't sign its webhooks; it sends HTTP Basic auth from credentials in the
 * webhook's URL. So the URL carries the username "postmark" and the secret
 * POSTMARK_WEBHOOK_PASSWORD, checked in constant time. Without the secret the endpoint
 * is off (404). Setting it up: src/worker/README.md, "Email".
 */
export const postmarkEventRoutes = new Hono<AppEnv>();

const WEBHOOK_USERNAME = "postmark";

const postmarkEventSchema = z.object({
  RecordType: z.string(),
  Type: z.string(),
  MessageID: z.string(),
  Description: z.string().max(2000),
}) satisfies z.ZodType<PostmarkDeliveryEvent>;

postmarkEventRoutes.use("/email/postmark-events", async (context, next) => {
  const password = context.env.POSTMARK_WEBHOOK_PASSWORD;
  if (!password) {
    throw new RequestError(404, "Postmark's webhook isn't set up on this helpdesk.");
  }
  const checkCredentials = basicAuth({
    verifyUser: async (username, givenPassword) => {
      const usernameMatches = await timingSafeEqual(username, WEBHOOK_USERNAME);
      const passwordMatches = await timingSafeEqual(givenPassword, password);
      return usernameMatches && passwordMatches;
    },
  });
  return checkCredentials(context, next);
});

postmarkEventRoutes.post("/email/postmark-events", jsonBody(postmarkEventSchema), async (context) => {
  await recordPostmarkEvent(context.env, context.var.db, context.req.valid("json"));
  return context.body(null, 204);
});
