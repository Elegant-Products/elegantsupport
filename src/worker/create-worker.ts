import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import { HELP_CENTRE_ROUTE } from "../shared/help-centre";
import { readBearerToken } from "./auth/tokens";
import { requireMember } from "./auth/middleware";
import { openDb } from "./db/client";
import { loadSavedAppOrigin } from "./lib/app-url";
import { receiveEmail } from "./email/receive-email";
import type { AppEnv } from "./env";
import { getExtensionRoutes, getHostJobHandlers } from "./extensions";
import { helpCentreApp } from "./help-centre/app";
import { helpCentreRobots } from "./help-centre/robots";
import { jobHandlers } from "./jobs/handlers";
import { runDueJobs } from "./jobs/run-jobs";
import { RequestError } from "./lib/errors";
import { closeStalePendingTicketsEverywhere } from "./domain/auto-close";
import { deleteExpiredHelpCentrePreviews } from "./domain/help-centre-preview";
import { accountRoutes } from "./routes/account";
import { accountLinkRoutes } from "./routes/account-links";
import { aiRoutes } from "./routes/ai";
import { aiSettingsRoutes } from "./routes/ai-settings";
import { apiKeyRoutes } from "./routes/api-keys";
import { authRoutes } from "./routes/auth";
import { liveRoutes } from "./routes/live";
import { liveChatRoutes } from "./routes/live-chat";
import { notificationRoutes } from "./routes/notifications";
import { pushRoutes } from "./routes/push";
import { widgetChatRoutes } from "./routes/widget-chat";
import { automationRoutes } from "./routes/automations";
import { knowledgeBaseRoutes } from "./routes/knowledge-base";
import { peopleRoutes } from "./routes/people";
import { devOutboxRoutes } from "./routes/dev-outbox";
import { fileRoutes, imageRoutes } from "./routes/files";
import { mailboxRoutes } from "./routes/mailboxes";
import { postmarkEventRoutes } from "./routes/postmark-events";
import { ratingPageRoutes } from "./routes/rating-pages";
import { satisfactionRoutes } from "./routes/satisfaction";
import { webhookRoutes } from "./routes/webhooks";
import { dataExportRoutes } from "./routes/data-export";
import { ticketRoutes } from "./routes/tickets";
import { widgetAnswerRoutes } from "./routes/widget-answers";
import { widgetSettingsRoutes } from "./routes/widget-settings";
import { widgetSiteRoutes } from "./routes/widget-site";
import { widgetVisitorRoutes } from "./routes/widget-visitor";
import { turnstileFrameRoutes } from "./routes/turnstile-frame";
// ---------- Tickets area: tags, saved replies, search and Trash ----------
import { purgeExpiredTrash } from "./domain/trash";
import { deleteUnsentUploads } from "./domain/files";
import { pruneOldRows } from "./domain/pruning";
import { sweepDataExports } from "./domain/data-export";
import { allTrashKinds } from "./domain/trash-kinds";
import { savedReplyRoutes } from "./routes/saved-replies";
import { siteConnectionRoutes, siteWorkspaceRoutes } from "./routes/site-connection";
import { storeRoutes } from "./routes/stores";
import { searchRoutes } from "./routes/search";
import { tagRoutes } from "./routes/tags";
import { trashRoutes } from "./routes/trash";
import { workspaceRoutes } from "./routes/workspace";
// ---------- MCP server and its OAuth sign-in ----------
import { handleMcpOrOAuth, isMcpOrOAuthPath } from "./mcp/oauth";
import { deleteExpiredOAuthRecords } from "./mcp/oauth-store";
import { mcpRoutes } from "./routes/mcp";

function messageForStatus(status: number): string {
  if (status === 403) {
    return "This request came from another site, so it was refused.";
  }
  return "That request couldn't be handled. Try again.";
}

/**
 * The Worker: the JSON API under /api, the public help centre's pages under /help
 * (help-centre/app.tsx), the cron that runs background jobs, and inbound email.
 * Everything else (the dashboard) is static assets: wrangler.jsonc sends only
 * /api/* and /help here, and serves index.html for any other path the assets
 * don't have, so the React router handles it. Conventions: src/worker/README.md.
 */
function createApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>().basePath("/api");

  // Refuses form-style requests from other sites (Hono's built-in CSRF check). JSON
  // requests from another site can't be sent without a CORS preflight, which this API
  // grants only to the widget's public endpoints (an embed key or a chat token, never the cookie), so
  // together with the SameSite cookie the session can't be ridden.
  // An API key request is left alone: it carries an Authorization header, which another
  // site can't send without that same preflight, and it uses no cookie to ride.
  const refuseOtherSites = csrf();
  app.use(async (context, next) => {
    if (readBearerToken(context) !== null) {
      await next();
      return;
    }
    await refuseOtherSites(context, next);
  });

  app.use(async (context, next) => {
    context.set("db", openDb(context.env.DB));
    await next();
  });

  // Before the membership check: nobody is signed in yet.
  app.route("/", authRoutes);
  app.route("/", accountLinkRoutes);
  // Checks the session itself: the person may have no workspace left.
  app.route("/", siteWorkspaceRoutes);
  // Public images: articles, logos and images in replies, shown in the help centre and in email.
  app.route("/", imageRoutes);
  // The rating email's links: the customer has no account; the link's token is the key.
  app.route("/", ratingPageRoutes);
  // Postmark's bounce and spam complaint webhook, behind its own Basic auth.
  app.route("/", postmarkEventRoutes);

  // The website widget, public and called from customers' sites: its live chat, and
  // widget.js's config, articles and contact form, and a returning visitor's conversations. CORS is open to any origin here (and
  // only here); each request then checks its Origin against the allowed websites.
  app.use("/widget/*", cors({ origin: (origin) => origin, allowMethods: ["GET", "POST"], allowHeaders: ["Authorization", "Content-Type"], maxAge: 600 }));
  app.route("/", widgetChatRoutes);
  app.route("/", widgetSiteRoutes);
  app.route("/", widgetVisitorRoutes);
  // The spam check's frame, which widget.js puts in its forms (Cloudflare Turnstile).
  app.route("/", turnstileFrameRoutes);
  // The AI teammate: the widget's AI answer, public like the chat (the /widget/* CORS rule above covers it).
  app.route("/", widgetAnswerRoutes);
  // A host's own public routes (its sign-up, a payment provider's webhook), after the open app's.
  for (const routes of getExtensionRoutes("public")) {
    app.route("/", routes);
  }

  // Everything below needs a signed-in member of the workspace.
  const memberRoutes = new Hono<AppEnv>();
  memberRoutes.use(requireMember);
  memberRoutes.route("/", workspaceRoutes);
  memberRoutes.route("/", ticketRoutes);
  // Realtime: live events, presence, notifications and live chat.
  memberRoutes.route("/", liveRoutes);
  memberRoutes.route("/", notificationRoutes);
  memberRoutes.route("/", pushRoutes);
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
  // The AI teammate: drafting replies.
  memberRoutes.route("/", aiRoutes);
  // Stores: a customer's purchases, and Settings → FluentCart.
  memberRoutes.route("/", storeRoutes);
  // Email: mailboxes, uploads and attachments, and the dev outbox.
  memberRoutes.route("/", mailboxRoutes);
  memberRoutes.route("/", fileRoutes);
  memberRoutes.route("/", devOutboxRoutes);
  // Automations, satisfaction ratings, webhooks and API keys.
  memberRoutes.route("/", automationRoutes);
  memberRoutes.route("/", satisfactionRoutes);
  memberRoutes.route("/", webhookRoutes);
  memberRoutes.route("/", apiKeyRoutes);
  // Export data: the whole workspace as a ZIP, built in the background.
  memberRoutes.route("/", dataExportRoutes);
  // MCP: the server's address, connected apps and the connect page.
  memberRoutes.route("/", mcpRoutes);
  memberRoutes.route("/", siteConnectionRoutes);
  // A host's own signed-in routes, after the open app's.
  for (const routes of getExtensionRoutes("member")) {
    memberRoutes.route("/", routes);
  }
  app.route("/", memberRoutes);

  app.notFound((context) => {
    return context.json({ message: "There's nothing at this address." }, 404);
  });

  app.onError((error, context: Context<AppEnv>) => {
    if (error instanceof RequestError) {
      return context.json({ message: error.message }, error.status);
    }
    if (error instanceof HTTPException) {
      return context.json({ message: messageForStatus(error.status) }, error.status);
    }
    console.error("Elegant Support request failed", error);
    return context.json({ message: "Something went wrong on our side. Try again in a moment." }, 500);
  });
  return app;
}

/**
 * The hourly cron in wrangler.jsonc: queues tickets left in Pending for auto-close,
 * deletes for good what has been in Trash for 30 days, deletes expired MCP sign-in
 * records and help-centre preview links, and ends or deletes data exports
 * (domain/data-export.ts). Each sweep is bounded, so the run stays within
 * D1's queries per invocation.
 */
const HOURLY_CRON = "0 * * * *";
/** The daily cron in wrangler.jsonc: deletes uploads no message took, and prunes rows that have done their job (domain/pruning.ts). */
const DAILY_CRON = "0 3 * * *";

/** Runs one of a cron's sweeps; a sweep that fails is logged and the cron goes on to the next. */
async function runSweep(name: string, sweep: () => Promise<void>): Promise<void> {
  try {
    await sweep();
  } catch (error) {
    console.error(`Elegant Support ${name} sweep failed`, error);
  }
}

/** /help and the pages under it, not an address that only starts the same, like /helpful. */
function isHelpCentrePath(pathname: string): boolean {
  return pathname === HELP_CENTRE_ROUTE || pathname.startsWith(`${HELP_CENTRE_ROUTE}/`);
}

/**
 * The Worker's handlers. Call it once, after any extension has registered at module
 * load: the open app's index.ts does, and so does a host such as the cloud edition,
 * which registers its routes and guards first.
 */
export function createWorker() {
  const app = createApp();
  return {
    // Each handler first loads the address first-run setup saved, for links while APP_URL is empty (lib/app-url.ts).
    async fetch(request, env, executionContext) {
      const url = new URL(request.url);
      if (url.pathname === "/robots.txt") {
        return helpCentreRobots(`${url.origin}${HELP_CENTRE_ROUTE}`);
      }
      await loadSavedAppOrigin(env, openDb(env.DB));
      if (isHelpCentrePath(url.pathname)) {
        return helpCentreApp.fetch(request, env, executionContext);
      }
      // The MCP server at /mcp and its OAuth sign-in (mcp/oauth.ts).
      if (isMcpOrOAuthPath(url.pathname)) {
        return handleMcpOrOAuth(request, env, executionContext);
      }
      return app.fetch(request, env, executionContext);
    },
    async scheduled(controller, env) {
      const db = openDb(env.DB);
      await loadSavedAppOrigin(env, db);
      const now = new Date();
      if (controller.cron === DAILY_CRON) {
        await runSweep("unsent uploads", () => deleteUnsentUploads(env, db, now));
        await runSweep("pruning", () => pruneOldRows(db, now));
        return;
      }
      if (controller.cron === HOURLY_CRON) {
        await runSweep("auto-close", () => closeStalePendingTicketsEverywhere(db, now));
        await runSweep("Trash purge", () => purgeExpiredTrash(env, db, allTrashKinds(), now));
        await runSweep("expired MCP sign-in records", () => deleteExpiredOAuthRecords(db));
        await runSweep("expired help centre previews", () => deleteExpiredHelpCentrePreviews(db, now));
        await runSweep("data exports", () => sweepDataExports(env, db, now));
        return;
      }
      await runDueJobs(db, env, { ...jobHandlers, ...getHostJobHandlers() }, now);
    },
    async email(message, env) {
      await loadSavedAppOrigin(env, openDb(env.DB));
      await receiveEmail(message, env);
    },
  } satisfies ExportedHandler<Env>;
}
