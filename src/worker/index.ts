import { Hono, type Context } from "hono";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import { requireMember } from "./auth/middleware";
import { openDb } from "./db/client";
import { receiveEmail } from "./email/receive-email";
import type { AppEnv } from "./env";
import { jobHandlers } from "./jobs/handlers";
import { runDueJobs } from "./jobs/run-jobs";
import { RequestError } from "./lib/errors";
import { closeStalePendingTicketsEverywhere } from "./domain/auto-close";
import { authRoutes } from "./routes/auth";
import { automationRoutes } from "./routes/automations";
import { ratingPageRoutes } from "./routes/rating-pages";
import { satisfactionRoutes } from "./routes/satisfaction";
import { webhookRoutes } from "./routes/webhooks";
import { ticketRoutes } from "./routes/tickets";
import { workspaceRoutes } from "./routes/workspace";

/**
 * The Worker: the JSON API under /api, the cron that runs background jobs, and
 * inbound email. Everything else (the dashboard) is static assets: wrangler.jsonc
 * sends only /api/* here, and serves index.html for any other path the assets don't
 * have, so the React router handles it. Conventions: src/worker/README.md.
 */

const app = new Hono<AppEnv>().basePath("/api");

// Refuses form-style requests from other sites (Hono's built-in CSRF check). JSON
// requests from another site can't be sent without a CORS preflight, which this API
// never grants, so together with the SameSite cookie the session can't be ridden.
app.use(csrf());

app.use(async (context, next) => {
  context.set("db", openDb(context.env.DB));
  await next();
});

// Before the membership check: nobody is signed in yet.
app.route("/", authRoutes);
// The rating email's links: the customer has no account; the link's token is the key.
app.route("/", ratingPageRoutes);

// Everything below needs a signed-in member of the workspace.
const memberRoutes = new Hono<AppEnv>();
memberRoutes.use(requireMember);
memberRoutes.route("/", workspaceRoutes);
memberRoutes.route("/", ticketRoutes);
memberRoutes.route("/", automationRoutes);
memberRoutes.route("/", satisfactionRoutes);
memberRoutes.route("/", webhookRoutes);
app.route("/", memberRoutes);

app.notFound((context) => {
  return context.json({ message: "There's nothing at this address." }, 404);
});

function messageForStatus(status: number): string {
  if (status === 403) {
    return "This request came from another site, so it was refused.";
  }
  return "That request couldn't be handled. Try again.";
}

app.onError((error, context: Context<AppEnv>) => {
  if (error instanceof RequestError) {
    return context.json({ message: error.message }, error.status);
  }
  if (error instanceof HTTPException) {
    return context.json({ message: messageForStatus(error.status) }, error.status);
  }
  console.error("ElegantSupport request failed", error);
  return context.json({ message: "Something went wrong on our side. Try again in a moment." }, 500);
});

const HOURLY_CRON = "0 * * * *";

export { WorkspaceRealtime } from "./realtime/workspace-realtime";

export default {
  fetch: app.fetch,
  async scheduled(controller, env) {
    const db = openDb(env.DB);
    const now = new Date();
    // Hourly sweeps (the "0 * * * *" cron in wrangler.jsonc).
    if (controller.cron === HOURLY_CRON) {
      await closeStalePendingTicketsEverywhere(env, db, now);
      return;
    }
    await runDueJobs(db, env, jobHandlers, now);
  },
  async email(message) {
    await receiveEmail(message);
  },
} satisfies ExportedHandler<Env>;
