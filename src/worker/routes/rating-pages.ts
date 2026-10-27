import { eq } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { SATISFACTION_SCORES } from "../../shared/satisfaction";
import type { SatisfactionScore } from "../../shared/types";
import { randomToken } from "../auth/tokens";
import { workspaces } from "../db/schema";
import { findRatingRequest, type RatingRequest } from "../domain/rating-requests";
import { addRatingComment, getSatisfactionSettings, ratingRefusal, recordRating, type RatingRefusal } from "../domain/satisfaction";
import type { AppEnv } from "../env";
import { chooseScorePage, commentThanksPage, messagePage, thanksPage, type PageFrame } from "./rating-page-html";

/**
 * The public pages behind a rating email's links, at /api/rate/<token>. No sign-in:
 * the token is the key. GET shows the choice (and sends it on by itself in a browser);
 * only POST records it, so a mail system's link checker can't rate the conversation.
 */
export const ratingPageRoutes = new Hono<AppEnv>();

const MAX_COMMENT_LENGTH = 1000;
const FALLBACK_BRAND_COLOR = "#3f3f46";
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

const REFUSAL_PAGES: Record<RatingRefusal, { title: string; message: string }> = {
  alreadyRated: { title: "Already rated", message: "You've already rated this conversation. Thank you!" },
  notClosed: { title: "Nothing to rate right now", message: "This conversation is open again. You'll be asked to rate it once it's closed." },
  ratingsOff: { title: "Ratings are off", message: "This team isn't collecting ratings right now." },
};

function isScore(value: unknown): value is SatisfactionScore {
  return typeof value === "string" && SATISFACTION_SCORES.includes(value as SatisfactionScore);
}

/** The token is in the address, so the page sends no Referer, isn't cached and runs only its own script. */
function sendPage(context: Context<AppEnv>, html: string, nonce: string, status: 200 | 404 | 409 = 200) {
  context.header("Content-Security-Policy", `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; form-action 'self'; base-uri 'none'`);
  context.header("Referrer-Policy", "no-referrer");
  context.header("Cache-Control", "no-store");
  context.header("X-Robots-Tag", "noindex");
  return context.html(html, status);
}

async function frameFor(context: Context<AppEnv>, request: RatingRequest | null): Promise<PageFrame> {
  const nonce = randomToken();
  if (!request) {
    return { workspaceName: "Rating", brandColor: FALLBACK_BRAND_COLOR, nonce };
  }
  const workspace = await context.var.db.query.workspaces.findFirst({ where: eq(workspaces.id, request.workspaceId) });
  let brandColor = FALLBACK_BRAND_COLOR;
  if (workspace && HEX_COLOR.test(workspace.brandColor)) {
    brandColor = workspace.brandColor;
  }
  return { workspaceName: workspace?.name ?? "", brandColor, nonce };
}

function expiredPage(context: Context<AppEnv>, frame: PageFrame) {
  const html = messagePage(
    frame,
    "This link doesn't work any more",
    "Rating links work for 30 days. Reply to the team's last email if you'd still like to tell them how it went.",
  );
  return sendPage(context, html, frame.nonce, 404);
}

ratingPageRoutes.get("/rate/:token", async (context) => {
  const request = await findRatingRequest(context.var.db, context.req.param("token"), new Date());
  const frame = await frameFor(context, request);
  if (!request) {
    return expiredPage(context, frame);
  }
  const refusal = await ratingRefusal(context.var.db, request.workspaceId, request.ticketId);
  if (refusal) {
    const { title, message } = REFUSAL_PAGES[refusal];
    return sendPage(context, messagePage(frame, title, message), frame.nonce);
  }
  const settings = await getSatisfactionSettings(context.var.db, request.workspaceId);
  const score = context.req.query("score");
  let chosen: SatisfactionScore | null = null;
  if (isScore(score)) {
    chosen = score;
  }
  return sendPage(context, chooseScorePage(frame, settings.question, chosen), frame.nonce);
});

ratingPageRoutes.post("/rate/:token", async (context) => {
  const token = context.req.param("token");
  const db = context.var.db;
  const request = await findRatingRequest(db, token, new Date());
  const frame = await frameFor(context, request);
  if (!request) {
    return expiredPage(context, frame);
  }
  const form = await context.req.parseBody();
  const score = form.score;
  if (!isScore(score)) {
    const settings = await getSatisfactionSettings(db, request.workspaceId);
    return sendPage(context, chooseScorePage(frame, settings.question, null), frame.nonce);
  }
  const refusal = await ratingRefusal(db, request.workspaceId, request.ticketId);
  if (refusal) {
    const { title, message } = REFUSAL_PAGES[refusal];
    return sendPage(context, messagePage(frame, title, message), frame.nonce, 409);
  }
  const recorded = await recordRating(context.env, db, request.workspaceId, request.ticketId, { score, comment: "" }, new Date());
  if (!recorded) {
    const { title, message } = REFUSAL_PAGES.alreadyRated;
    return sendPage(context, messagePage(frame, title, message), frame.nonce, 409);
  }
  const settings = await getSatisfactionSettings(db, request.workspaceId);
  return sendPage(context, thanksPage(frame, token, score, settings.askForComment), frame.nonce);
});

ratingPageRoutes.post("/rate/:token/comment", async (context) => {
  const db = context.var.db;
  const request = await findRatingRequest(db, context.req.param("token"), new Date());
  const frame = await frameFor(context, request);
  if (!request) {
    return expiredPage(context, frame);
  }
  const form = await context.req.parseBody();
  let comment = "";
  if (typeof form.comment === "string") {
    comment = form.comment.trim().slice(0, MAX_COMMENT_LENGTH);
  }
  await addRatingComment(context.env, db, request.workspaceId, request.ticketId, comment);
  return sendPage(context, commentThanksPage(frame), frame.nonce);
});
