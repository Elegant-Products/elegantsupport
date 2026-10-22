import type { ArticleStatus, Id, KbCategoryIcon } from "../../src/shared/types";
import { kbArticles, kbCategories } from "../../src/worker/db/schema";
import { newId } from "../../src/worker/lib/ids";
import { db } from "./world";

/** Knowledge base test data: categories and articles, with fresh ids and slugs every call. */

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
    authorAgentId: options.authorAgentId ?? null,
    views: options.views ?? 0,
    helpfulCount: 0,
    notHelpfulCount: 0,
    updatedAt: options.updatedAt ?? NOW,
    trashedAt: options.trashed ? NOW : null,
  });
  return { id, slug };
}
