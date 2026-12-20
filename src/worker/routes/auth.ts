import { Hono } from "hono";
import { z } from "zod";
import type { SignInResult } from "../../shared/types";
import { clearSessionCookie, readSessionToken, setSessionCookie } from "../auth/session-cookie";
import { createSession, deleteSession } from "../auth/sessions";
import { getAgent } from "../domain/agents";
import { signIn } from "../domain/auth";
import type { AppEnv } from "../env";
import { ipAddressOf } from "../lib/app-url";
import { jsonBody } from "../lib/validation";

/** Signing in and out. These sit before the membership check: nobody is signed in yet. */
export const authRoutes = new Hono<AppEnv>();

const signInSchema = z.object({
  email: z.string().min(1),
  password: z.string().min(1),
});

authRoutes.post("/auth/sign-in", jsonBody(signInSchema), async (context) => {
  const db = context.var.db;
  const now = new Date();
  const { email, password } = context.req.valid("json");
  const ipAddress = ipAddressOf(context);
  const signedIn = await signIn(db, { email, password, ipAddress }, now);
  const membership = signedIn.membership;
  if (membership === null) {
    // A cloud account with no workspace left: signed in, to create one.
    const session = await createSession(db, signedIn.userId, null, now);
    setSessionCookie(context, session.token, session.expiresAt);
    const result: SignInResult = { agent: null };
    return context.json(result);
  }
  const session = await createSession(db, signedIn.userId, membership.workspaceId, now);
  setSessionCookie(context, session.token, session.expiresAt);
  const result: SignInResult = { agent: await getAgent(db, membership.workspaceId, membership.agentId, now) };
  return context.json(result);
});

authRoutes.post("/auth/sign-out", async (context) => {
  const token = readSessionToken(context);
  if (token) {
    await deleteSession(context.var.db, token);
  }
  clearSessionCookie(context);
  return context.body(null, 204);
});
