import { Hono } from "hono";
import { requirePermission } from "../auth/middleware";
import { listDataExports, readDataExportArchive, startDataExport } from "../domain/data-export";
import type { AppEnv } from "../env";
import { attachmentDisposition } from "../lib/content-disposition";

/**
 * Settings → Export data (Export data permission): the exports so far, starting one,
 * and downloading a finished one's archive. An API key works here as in the dashboard.
 */
export const dataExportRoutes = new Hono<AppEnv>();

dataExportRoutes.use("/exports", requirePermission("exportData"));
dataExportRoutes.use("/exports/*", requirePermission("exportData"));

dataExportRoutes.get("/exports", async (context) => {
  return context.json(await listDataExports(context.var.db, context.var.member.workspace.id, new Date()));
});

dataExportRoutes.post("/exports", async (context) => {
  return context.json(await startDataExport(context.var.db, context.var.member, new Date()), 201);
});

dataExportRoutes.get("/exports/:exportId/download", async (context) => {
  const archive = await readDataExportArchive(context.env, context.var.db, context.var.member, context.req.param("exportId"), new Date());
  return new Response(archive.body, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Length": String(archive.sizeBytes),
      "Content-Disposition": attachmentDisposition(archive.fileName),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
});
