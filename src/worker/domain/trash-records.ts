import { and, desc, eq, isNotNull } from "drizzle-orm";
import type { AutomationRule, Id, WebhookDeliveryResult, WebhookEndpoint } from "../../shared/types";
import type { Db } from "../db/client";
import { automationRules, webhookDeliveries, webhookEndpoints } from "../db/schema";

/**
 * The records of other areas as Trash lists them: webhook endpoints and automation
 * rules (automations). Articles come from domain/knowledge-base.ts, customers and
 * teams from the people area.
 * Each reads only rows in Trash. When the owning area's own row-to-contract function
 * lands, Trash should use that one instead of these.
 */

// ---------- Webhook endpoints ----------

const SECRET_HINT_LENGTH = 4;

async function lastDeliveryOf(db: Db, endpointId: Id): Promise<WebhookDeliveryResult | null> {
  const [delivery] = await db
    .select({ at: webhookDeliveries.at, succeeded: webhookDeliveries.succeeded, responseCode: webhookDeliveries.responseCode })
    .from(webhookDeliveries)
    .where(eq(webhookDeliveries.endpointId, endpointId))
    .orderBy(desc(webhookDeliveries.at))
    .limit(1);
  return delivery ?? null;
}

export async function trashedWebhookEndpoints(db: Db, workspaceId: Id): Promise<WebhookEndpoint[]> {
  const rows = await db
    .select()
    .from(webhookEndpoints)
    .where(and(eq(webhookEndpoints.workspaceId, workspaceId), isNotNull(webhookEndpoints.trashedAt)));
  const list: WebhookEndpoint[] = [];
  for (const row of rows) {
    list.push({
      id: row.id,
      url: row.url,
      events: row.events,
      enabled: row.enabled,
      secretHint: row.secret.slice(-SECRET_HINT_LENGTH),
      createdAt: row.createdAt,
      lastDelivery: await lastDeliveryOf(db, row.id),
      trashedAt: row.trashedAt,
    });
  }
  return list;
}

// ---------- Automation rules ----------

export async function trashedAutomationRules(db: Db, workspaceId: Id): Promise<AutomationRule[]> {
  const rows = await db
    .select()
    .from(automationRules)
    .where(and(eq(automationRules.workspaceId, workspaceId), isNotNull(automationRules.trashedAt)));
  const list: AutomationRule[] = [];
  for (const row of rows) {
    list.push({
      id: row.id,
      name: row.name,
      enabled: row.enabled,
      trigger: row.trigger,
      conditions: row.conditions,
      actions: row.actions,
      lastRunAt: row.lastRunAt,
      runCount: row.runCount,
      trashedAt: row.trashedAt,
    });
  }
  return list;
}
