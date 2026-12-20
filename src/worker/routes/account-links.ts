import { Hono, type Context } from "hono";
import { z } from "zod";
import type { AcceptInviteInput, InstallSetupInput } from "../../shared/types";
import { setSessionCookie } from "../auth/session-cookie";
import { createSession } from "../auth/sessions";
import { getAgent } from "../domain/agents";
import type { SignedIn } from "../domain/auth";
import { acceptInvite, getInvite } from "../domain/invites";
import { getInstallStatus, setUpInstall } from "../domain/install";
import { confirmMailbox, getMailboxConfirmationLink } from "../domain/mailboxes";
import { getPasswordResetLink, requestPasswordReset, resetPassword } from "../domain/password-reset";
import { confirmEmailChange, getEmailChangeLink } from "../domain/profile";
import type { AppEnv } from "../env";
import { ipAddressOf, requestOrigin } from "../lib/app-url";
import { emailSchema, timezoneSchema } from "../lib/schemas";
import { jsonBody } from "../lib/validation";

/**
 * Pages people open before they're signed in: password reset links, invite links,
 * email-change and support-address confirmations, and a self-hosted install's first-run setup. The
 * random token in each link is the proof; these sit before the membership check.
 */
export const accountLinkRoutes = new Hono<AppEnv>();

const resetRequestSchema = z.object({ email: z.string().max(254) });

const newPasswordSchema = z.object({ password: z.string().max(200) });

const acceptInviteSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("newAccount"), name: z.string().max(100), password: z.string().max(200) }),
  z.object({ kind: z.literal("existingAccount"), password: z.string().max(200) }),
]) satisfies z.ZodType<AcceptInviteInput>;

const installSchema = z.object({
  workspaceName: z.string().max(100),
  name: z.string().max(100),
  email: emailSchema,
  password: z.string().max(200),
  timezone: timezoneSchema,
}) satisfies z.ZodType<InstallSetupInput>;

/** Starts a session for someone who just joined or set up a workspace, and answers with their Agent. */
async function signInAfter(context: Context<AppEnv>, signedIn: SignedIn, now: Date) {
  const db = context.var.db;
  const session = await createSession(db, signedIn.userId, signedIn.workspaceId, now);
  setSessionCookie(context, session.token, session.expiresAt);
  return context.json(await getAgent(db, signedIn.workspaceId, signedIn.agentId, now));
}

// ---------- Password reset ----------

/**
 * Always a 204, and the work happens after the answer has gone, so neither the answer
 * nor the time it takes says whether the email has an account.
 */
accountLinkRoutes.post("/account/password-reset", jsonBody(resetRequestSchema), (context) => {
  const { email } = context.req.valid("json");
  const work = requestPasswordReset(context.env, context.var.db, email, new Date()).catch((error: unknown) => {
    console.error("Elegant Support password reset failed", error);
  });
  context.executionCtx.waitUntil(work);
  return context.body(null, 204);
});

accountLinkRoutes.get("/account/password-reset/:token", async (context) => {
  return context.json(await getPasswordResetLink(context.var.db, context.req.param("token"), new Date()));
});

accountLinkRoutes.post("/account/password-reset/:token", jsonBody(newPasswordSchema), async (context) => {
  const { password } = context.req.valid("json");
  await resetPassword(context.env, context.var.db, context.req.param("token"), password, new Date());
  return context.body(null, 204);
});

// ---------- Invites ----------

accountLinkRoutes.get("/invites/:token", async (context) => {
  return context.json(await getInvite(context.var.db, context.req.param("token"), new Date()));
});

accountLinkRoutes.post("/invites/:token/accept", jsonBody(acceptInviteSchema), async (context) => {
  const now = new Date();
  const signedIn = await acceptInvite(context.var.db, context.req.param("token"), context.req.valid("json"), ipAddressOf(context), now);
  return signInAfter(context, signedIn, now);
});

// ---------- Confirming a new email address ----------

accountLinkRoutes.get("/account/email-change/:token", async (context) => {
  return context.json(await getEmailChangeLink(context.var.db, context.req.param("token"), new Date()));
});

accountLinkRoutes.post("/account/email-change/:token", async (context) => {
  await confirmEmailChange(context.var.db, context.req.param("token"), new Date());
  return context.body(null, 204);
});

// ---------- Confirming a mailbox's support address ----------

accountLinkRoutes.get("/account/mailbox-confirmation/:token", async (context) => {
  return context.json(await getMailboxConfirmationLink(context.var.db, context.req.param("token"), new Date()));
});

accountLinkRoutes.post("/account/mailbox-confirmation/:token", async (context) => {
  await confirmMailbox(context.var.db, context.req.param("token"), new Date());
  return context.body(null, 204);
});

// ---------- First-run setup of a self-hosted install ----------

accountLinkRoutes.get("/install", async (context) => {
  return context.json(await getInstallStatus(context.var.db));
});

accountLinkRoutes.post("/install", jsonBody(installSchema), async (context) => {
  const now = new Date();
  const setUpOn = requestOrigin(context);
  const signedIn = await setUpInstall(context.var.db, context.req.valid("json"), setUpOn, now);
  return signInAfter(context, signedIn, now);
});
