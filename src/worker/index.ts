import { Hono, type Context } from "hono";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import { HELP_CENTRE_ROUTE } from "../shared/help-centre";
import { requireMember } from "./auth/middleware";
import { openDb } from "./db/client";
import { receiveEmail } from "./email/receive-email";
import type { AppEnv } from "./env";
import { helpCentreApp } from "./help-centre/app";
import { jobHandlers } from "./jobs/handlers";
import { runDueJobs } from "./jobs/run-jobs";
import { RequestError } from "./lib/errors";
import { accountRoutes } from "./routes/account";
import { accountLinkRoutes } from "./routes/account-links";
import { aiSettingsRoutes } from "./routes/ai-settings";
import { authRoutes } from "./routes/auth";
import { liveRoutes } from "./routes/live";
import { liveChatRoutes } from "./routes/live-chat";
import { notificationRoutes } from "./routes/notifications";
import { widgetChatRoutes } from "./routes/widget-chat";
import { knowledgeBaseRoutes } from "./routes/knowledge-base";
import { peopleRoutes } from "./routes/people";
import { devOutboxRoutes } from "./routes/dev-outbox";
import { fileRoutes, imageRoutes } from "./routes/files";
import { mailboxRoutes } from "./routes/mailboxes";
import { ticketRoutes } from "./routes/tickets";
import { widgetSettingsRoutes } from "./routes/widget-settings";
// ---------- Tickets area: tags, saved replies, search and Trash ----------
import { purgeExpiredTrash } from "./domain/trash";
import { trashKinds } from "./domain/trash-kinds";
import { savedReplyRoutes } from "./routes/saved-replies";
import { searchRoutes } from "./routes/search";
import { tagRoutes } from "./routes/tags";
import { trashRoutes } from "./routes/trash";
import { workspaceRoutes } from "./routes/workspace";

/**
 * The Worker: the JSON API under /api, the public help centre's pages under /help
 * (help-centre/app.tsx), the cron that runs background jobs, and inbound email.
 * Everything else (the dashboard) is static assets: wrangler.jsonc sends only
 * /api/* and /help here, and serves index.html for any other path the assets
 * don't have, so the React router handles it. Conventions: src/worker/README.md.
 */

const app = new Hono<AppEnv>().basePath("/api");

// Refuses form-style requests from other sites (Hono's built-in CSRF check). JSON
// requests from another site can't be sent without a CORS preflight, which this API
// grants only to the widget's chat endpoints (they use a token, never the cookie), so
// together with the SameSite cookie the session can't be ridden.
app.use(csrf());

app.use(async (context, next) => {
  context.set("db", openDb(context.env.DB));
  await next();
});

// Before the membership check: nobody is signed in yet.
app.route("/", authRoutes);
app.route("/", accountLinkRoutes);
// Public images: articles, logos and images in replies, shown in the help centre and in email.
app.route("/", imageRoutes);

// Realtime: the website widget's live chat, public and called from customers' sites.
app.route("/", widgetChatRoutes);

// Everything below needs a signed-in member of the workspace.
const memberRoutes = new Hono<AppEnv>();
memberRoutes.use(requireMember);
memberRoutes.route("/", workspaceRoutes);
memberRoutes.route("/", ticketRoutes);
// Realtime: live events, presence, notifications and live chat.
memberRoutes.route("/", liveRoutes);
memberRoutes.route("/", notificationRoutes);
memberRoutes.route("/", liveChatRoutes);
memberRoutes.route("/", tagRoutes);
memberRoutes.route("/", savedReplyRoutes);
memberRoutes.route("/", searchRoutes);
memberRoutes.route("/", trashRoutes);
memberRoutes.route("/", peopleRoutes);
memberRoutes.route("/", accountRoutes);
// Knowledge base, help centre, widget and AI settings.
memberRoutes.route("/", knowledgeBaseRoutes);
memberRoutes.route("/", widgetSettingsRoutes);
memberRoutes.route("/", aiSettingsRoutes);
// Email: mailboxes, uploads and attachments, and the dev outbox.
memberRoutes.route("/", mailboxRoutes);
memberRoutes.route("/", fileRoutes);
memberRoutes.route("/", devOutboxRoutes);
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

export { WorkspaceRealtime } from "./realtime/workspace-realtime";

/** The daily cron in wrangler.jsonc: deletes for good whatever has been in Trash for 30 days. */
const DAILY_CRON = "0 3 * * *";

/** /help and the pages under it, not an address that only starts the same, like /helpful. */
function isHelpCentrePath(pathname: string): boolean {
  return pathname === HELP_CENTRE_ROUTE || pathname.startsWith(`${HELP_CENTRE_ROUTE}/`);
}

export default {
  fetch(request, env, executionContext) {
    if (isHelpCentrePath(new URL(request.url).pathname)) {
      return helpCentreApp.fetch(request, env, executionContext);
    }
    return app.fetch(request, env, executionContext);
  },
  async scheduled(controller, env) {
    if (controller.cron === DAILY_CRON) {
      await purgeExpiredTrash(env, openDb(env.DB), trashKinds, new Date());
      return;
    }
    await runDueJobs(openDb(env.DB), env, jobHandlers, new Date());
  },
  async email(message, env) {
    await receiveEmail(message, env);
  },
} satisfies ExportedHandler<Env>;
