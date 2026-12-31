import { Hono } from "hono";
import { z } from "zod";
import { requirePermission } from "../auth/middleware";
import { listNotifications, markAllNotificationsRead, markNotificationsRead, markTicketRead } from "../domain/notifications";
import type { AppEnv } from "../env";
import { jsonBody } from "../lib/validation";

/** The signed-in agent's notifications: the bell's list and marking them read. */
export const notificationRoutes = new Hono<AppEnv>();

const markReadSchema = z.object({
  notificationIds: z.array(z.string().min(1)).max(500),
});

notificationRoutes.get("/notifications", async (context) => {
  return context.json(await listNotifications(context.var.db, context.var.member));
});

notificationRoutes.post("/notifications/read", jsonBody(markReadSchema), async (context) => {
  await markNotificationsRead(context.var.db, context.var.member, context.req.valid("json").notificationIds);
  return context.body(null, 204);
});

/** Under /notifications, which the cloud keeps open while a workspace is read-only. */
notificationRoutes.post("/notifications/tickets/:ticketId/read", requirePermission("workTickets"), async (context) => {
  await markTicketRead(context.var.db, context.var.member, context.req.param("ticketId"), new Date());
  return context.body(null, 204);
});

notificationRoutes.post("/notifications/read-all", async (context) => {
  await markAllNotificationsRead(context.var.db, context.var.member);
  return context.body(null, 204);
});
