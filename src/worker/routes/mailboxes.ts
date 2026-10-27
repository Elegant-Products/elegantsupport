import { Hono } from "hono";
import { z } from "zod";
import { requirePermission } from "../auth/middleware";
import { createMailbox, getInboundEmailSetup, getSenderDomain, listMailboxes, resendMailboxConfirmation, verifySenderDomain } from "../domain/mailboxes";
import type { AppEnv } from "../env";
import { jsonBody } from "../lib/validation";

/** Mailboxes, where their mail comes in, confirming their support address, and the DNS records that let replies go out from them. */
export const mailboxRoutes = new Hono<AppEnv>();

const canManageSettings = requirePermission("manageSettings");

const newMailboxSchema = z.object({
  name: z.string().trim().min(1),
  supportAddress: z.email(),
});

// Every member: the inbox filters by mailbox.
mailboxRoutes.get("/mailboxes", async (context) => {
  return context.json(await listMailboxes(context.var.db, context.var.member.workspace.id));
});

mailboxRoutes.post("/mailboxes", canManageSettings, jsonBody(newMailboxSchema), async (context) => {
  const input = context.req.valid("json");
  return context.json(await createMailbox(context.env, context.var.db, context.var.member, input, new Date()), 201);
});

mailboxRoutes.get("/mailboxes/inbound-setup", canManageSettings, (context) => {
  return context.json(getInboundEmailSetup(context.env));
});

mailboxRoutes.post("/mailboxes/:mailboxId/confirmation", canManageSettings, async (context) => {
  return context.json(await resendMailboxConfirmation(context.env, context.var.db, context.var.member, context.req.param("mailboxId"), new Date()));
});

mailboxRoutes.get("/mailboxes/:mailboxId/sender-domain", canManageSettings, async (context) => {
  return context.json(await getSenderDomain(context.env, context.var.db, context.var.member, context.req.param("mailboxId")));
});

mailboxRoutes.post("/mailboxes/:mailboxId/sender-domain/verify", canManageSettings, async (context) => {
  return context.json(await verifySenderDomain(context.env, context.var.db, context.var.member, context.req.param("mailboxId")));
});
