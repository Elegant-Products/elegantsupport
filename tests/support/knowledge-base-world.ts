import { exports } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import type { ArticleStatus, Id, KbCategoryIcon } from "../../src/shared/types";
import { kbArticles, kbCategories, mailboxes, workspaces } from "../../src/worker/db/schema";
import { newId } from "../../src/worker/lib/ids";
import { addWorkspace, db } from "./world";

/** Knowledge base test data (categories and articles, with fresh ids and slugs every call) and calls to the public help centre. */

const NOW = new Date().toISOString();

interface CategoryOptions {
  name?: string;
  icon?: KbCategoryIcon;
  position?: number;
}

export async function addKbCategory(workspaceId: Id, options: CategoryOptions = {}): Promise<{ id: Id; slug: string }> {
  const id = newId("kc");
  const slug = `category-${id.slice(-8)}`;
  await db.insert(kbCategories).values({
    id,
    workspaceId,
    name: options.name ?? "Getting started",
    slug,
    description: "Install and set up.",
    icon: options.icon ?? "rocket",
    position: options.position ?? 0,
  });
  return { id, slug };
}

interface ArticleOptions {
  title?: string;
  body?: string;
  status?: ArticleStatus;
  position?: number;
  views?: number;
  trashed?: boolean;
  updatedAt?: string;
  authorAgentId?: Id;
}

export async function addKbArticle(workspaceId: Id, categoryId: Id, options: ArticleOptions = {}): Promise<{ id: Id; slug: string }> {
  const id = newId("ka");
  const slug = `article-${id.slice(-8)}`;
  await db.insert(kbArticles).values({
    id,
    workspaceId,
    categoryId,
    title: options.title ?? "Install the plugin",
    slug,
    body: options.body ?? "Download the zip and upload it.",
    status: options.status ?? "published",
    position: options.position ?? 0,
    authorAgentId: options.authorAgentId ?? null,
    views: options.views ?? 0,
    helpfulCount: 0,
    notHelpfulCount: 0,
    updatedAt: options.updatedAt ?? NOW,
    trashedAt: options.trashed ? NOW : null,
  });
  return { id, slug };
}

// ---------- The public help centre ----------

const ORIGIN = "https://helpdesk.example.com";

/** Loads a help-centre page, as a reader's browser would. `path` starts after /help. */
export function callHelpCentre(path: string, init: RequestInit = {}): Promise<Response> {
  return exports.default.fetch(new Request(`${ORIGIN}/help${path}`, init));
}

/**
 * A form post from the help centre's own pages, from a visitor address of its own, so
 * the per-IP limit on Contact us never carries over from one test to the next.
 */
export function postForm(fields: Record<string, string>, cookie?: string, ipAddress: string = newId("ip")): RequestInit {
  const headers: Record<string, string> = { "Content-Type": "application/x-www-form-urlencoded", Origin: ORIGIN, "CF-Connecting-IP": ipAddress };
  if (cookie) {
    headers.Cookie = cookie;
  }
  return { method: "POST", headers, body: new URLSearchParams(fields).toString(), redirect: "manual" };
}

/**
 * The open app serves the help centre of the install's first workspace. This
 * one is dated before any other test's, so it is the one /help shows.
 */
export async function addHelpCentreWorkspace(): Promise<Id> {
  const workspaceId = await addWorkspace("Lumen Plugins");
  await db.update(workspaces).set({ createdAt: "1970-01-01T00:00:00.000Z" }).where(eq(workspaces.id, workspaceId));
  return workspaceId;
}

/** A mailbox, so the contact form has somewhere to put new tickets. */
export async function addMailbox(workspaceId: Id): Promise<Id> {
  const id = newId("mb");
  await db.insert(mailboxes).values({
    id,
    workspaceId,
    name: "Support",
    supportAddress: "support@example.com",
    forwardingAddress: `${id}@inbound.example.com`,
    forwardingVerified: true,
    supportAddressConfirmed: false,
    outboundStatus: "verified",
    createdAt: NOW,
  });
  return id;
}
