import { and, count, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import type { AutomationRule, Customer, Id, KbArticle, Team, WebhookDeliveryResult, WebhookEndpoint } from "../../shared/types";
import type { Db } from "../db/client";
import { agents, automationRules, customers, kbArticles, teamMembers, teams, tickets, users, webhookDeliveries, webhookEndpoints } from "../db/schema";

/**
 * The records of other areas as Trash lists them: customers and teams (people),
 * articles (knowledge base), webhook endpoints and automation rules (automations).
 * Each reads only rows in Trash. When the owning area's own row-to-contract function
 * lands, Trash should use that one instead of these.
 */

// ---------- Customers ----------

/** Conversations per customer, Trash left out. */
async function ticketCounts(db: Db, workspaceId: Id, customerIds: Id[]): Promise<Map<Id, number>> {
  const rows = await db
    .select({ customerId: tickets.customerId, tickets: count() })
    .from(tickets)
    .where(and(eq(tickets.workspaceId, workspaceId), inArray(tickets.customerId, customerIds), isNull(tickets.trashedAt)))
    .groupBy(tickets.customerId);
  const byCustomer = new Map<Id, number>();
  for (const row of rows) {
    byCustomer.set(row.customerId, row.tickets);
  }
  return byCustomer;
}

export async function trashedCustomers(db: Db, workspaceId: Id): Promise<Customer[]> {
  const rows = await db
    .select()
    .from(customers)
    .where(and(eq(customers.workspaceId, workspaceId), isNotNull(customers.trashedAt)));
  const ids: Id[] = [];
  for (const row of rows) {
    ids.push(row.id);
  }
  const counts = await ticketCounts(db, workspaceId, ids);
  const list: Customer[] = [];
  for (const row of rows) {
    list.push({
      id: row.id,
      name: row.name,
      email: row.email,
      company: row.company,
      createdAt: row.createdAt,
      ticketCount: counts.get(row.id) ?? 0,
      lastSeenAt: row.lastSeenAt,
      licence: row.licence,
      trashedAt: row.trashedAt,
    });
  }
  return list;
}

// ---------- Teams ----------

/** A team in Trash keeps its members, so they show on it again when it is restored. */
export async function trashedTeams(db: Db, workspaceId: Id): Promise<Team[]> {
  const rows = await db
    .select()
    .from(teams)
    .where(and(eq(teams.workspaceId, workspaceId), isNotNull(teams.trashedAt)));
  const members = await db.select().from(teamMembers).where(eq(teamMembers.workspaceId, workspaceId));
  const list: Team[] = [];
  for (const row of rows) {
    const memberIds: Id[] = [];
    for (const member of members) {
      if (member.teamId === row.id) {
        memberIds.push(member.agentId);
      }
    }
    list.push({ id: row.id, name: row.name, description: row.description, memberIds, trashedAt: row.trashedAt });
  }
  return list;
}

// ---------- Articles ----------

export async function trashedArticles(db: Db, workspaceId: Id): Promise<KbArticle[]> {
  const rows = await db
    .select({ article: kbArticles, authorName: users.name })
    .from(kbArticles)
    .leftJoin(agents, eq(agents.id, kbArticles.authorAgentId))
    .leftJoin(users, eq(users.id, agents.userId))
    .where(and(eq(kbArticles.workspaceId, workspaceId), isNotNull(kbArticles.trashedAt)));
  const list: KbArticle[] = [];
  for (const { article, authorName } of rows) {
    list.push({
      id: article.id,
      categoryId: article.categoryId,
      title: article.title,
      slug: article.slug,
      body: article.body,
      status: article.status,
      updatedAt: article.updatedAt,
      views: article.views,
      helpfulVotes: { helpful: article.helpfulCount, notHelpful: article.notHelpfulCount },
      authorName: authorName ?? "",
      trashedAt: article.trashedAt,
    });
  }
  return list;
}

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
