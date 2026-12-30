import { Hono } from "hono";
import { z } from "zod";
import type { ProfilePatch } from "../../shared/types";
import { requireSession } from "../auth/middleware";
import { readSessionToken } from "../auth/session-cookie";
import {
  cancelEmailChange,
  changePassword,
  getProfile,
  requestEmailChange,
  resendEmailChange,
  updateProfile,
  type EmailChangeRequest,
  type PasswordChange,
} from "../domain/profile";
import type { AppEnv } from "../env";
import { enterTicketWorkspace } from "../domain/tickets";
import { ipAddressOf } from "../lib/app-url";
import { RequestError } from "../lib/errors";
import { emailSchema, imageUrlSchema } from "../lib/schemas";
import { jsonBody } from "../lib/validation";

/** The signed-in agent's profile: details, email address and password; and which workspace they are in. */
export const accountRoutes = new Hono<AppEnv>();

const profilePatchSchema = z.object({
  name: z.string().max(100).optional(),
  jobTitle: z.string().max(100).optional(),
  avatarUrl: imageUrlSchema.nullable().optional(),
  signature: z.string().max(5000).optional(),
}) satisfies z.ZodType<ProfilePatch>;

const emailChangeSchema = z.object({
  newEmail: emailSchema,
  currentPassword: z.string().min(1),
}) satisfies z.ZodType<EmailChangeRequest>;

const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().max(200),
}) satisfies z.ZodType<PasswordChange>;

const SIGNED_OUT = "You're signed out. Sign in again to carry on.";

const ticketWorkspaceSchema = z.object({ ticketId: z.string().min(1).max(64) });

accountRoutes.get("/me/profile", async (context) => {
  return context.json(await getProfile(context.var.db, context.var.member));
});

accountRoutes.patch("/me/profile", jsonBody(profilePatchSchema), async (context) => {
  return context.json(await updateProfile(context.var.db, context.var.member, context.req.valid("json")));
});

// Changing the sign-in email leads to the whole account (a password reset goes to
// the new address), so an API key can never start, resend or cancel it, and starting
// it needs the current password.
accountRoutes.post("/me/email-change", requireSession, jsonBody(emailChangeSchema), async (context) => {
  const input = context.req.valid("json");
  return context.json(await requestEmailChange(context.env, context.var.db, context.var.member, input, ipAddressOf(context), new Date()));
});

accountRoutes.post("/me/email-change/resend", requireSession, async (context) => {
  return context.json(await resendEmailChange(context.env, context.var.db, context.var.member, new Date()));
});

accountRoutes.delete("/me/email-change", requireSession, async (context) => {
  return context.json(await cancelEmailChange(context.var.db, context.var.member));
});

accountRoutes.post("/me/password", jsonBody(passwordChangeSchema), async (context) => {
  const sessionToken = readSessionToken(context);
  if (!sessionToken) {
    throw new RequestError(401, SIGNED_OUT);
  }
  await changePassword(context.env, context.var.db, context.var.member, context.req.valid("json"), sessionToken, ipAddressOf(context), new Date());
  return context.body(null, 204);
});

/** Under /me, which a host may keep open while it refuses changes to the workspace (the cloud's read-only one). */
accountRoutes.post("/me/enter-ticket-workspace", requireSession, jsonBody(ticketWorkspaceSchema), async (context) => {
  const sessionToken = readSessionToken(context);
  if (!sessionToken) {
    throw new RequestError(401, SIGNED_OUT);
  }
  await enterTicketWorkspace(context.var.db, context.var.member, sessionToken, context.req.valid("json").ticketId);
  return context.body(null, 204);
});
