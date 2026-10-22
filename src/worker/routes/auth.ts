import { Hono } from "hono";
import { z } from "zod";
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
  const session = await createSession(db, signedIn.userId, signedIn.workspaceId, now);
  setSessionCookie(context, session.token, session.expiresAt);
  return context.json(await getAgent(db, signedIn.workspaceId, signedIn.agentId, now));
});

authRoutes.post("/auth/sign-out", async (context) => {
  const token = readSessionToken(context);
  if (token) {
    await deleteSession(context.var.db, token);
  }
  clearSessionCookie(context);
  return context.body(null, 204);
});
