import { Hono } from "hono";
import { z } from "zod";
import type { WidgetAiQuestion } from "../../shared/types";
import { answerWidgetQuestion, MAX_QUESTION_LENGTH } from "../ai/widget-answer";
import type { AppEnv } from "../env";
import { appUrlOf } from "../lib/app-url";
import { RequestError } from "../lib/errors";
import { jsonBody } from "../lib/validation";

/**
 * The widget's AI answer, called from customers' own websites like the widget's chat
 * (routes/widget-chat.ts): no cookie, CORS from the /widget/* rule in create-worker.ts, the page's
 * Origin checked against the workspace's allowed websites, and Cloudflare's rate
 * limiter capping questions per IP address, since each one can cost the workspace a call.
 */
export const widgetAnswerRoutes = new Hono<AppEnv>();

const questionSchema = z.object({
  embedKey: z.string().min(1).max(100),
  question: z.string().max(MAX_QUESTION_LENGTH),
}) satisfies z.ZodType<WidgetAiQuestion>;

widgetAnswerRoutes.post("/widget/answers", jsonBody(questionSchema), async (context) => {
  const address = context.req.header("CF-Connecting-IP") ?? "unknown";
  const { success } = await context.env.WIDGET_AI_ANSWERS.limit({ key: address });
  if (!success) {
    throw new RequestError(429, "That's a lot of questions at once. Wait a minute and try again.");
  }
  const input = context.req.valid("json");
  return context.json(await answerWidgetQuestion(context.env, context.var.db, input, context.req.header("Origin"), appUrlOf(context), new Date()));
});
