import { Link, useNavigate, useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import { BookOpen, ExternalLink, FolderOpen, Plus } from "lucide-react";
import type { ArticleStatus, KbArticle } from "../../../shared/types";
import { useKbArticles, useKbCategories, useWorkspace } from "../../api/queries";
import { Button, ButtonLink } from "../../components/button";
import { EmptyCard, LoadingCard, PageHeader } from "../../components/layout";
import { InlineMessage, SectionError, Skeleton } from "../../components/states";
import { RowLink, Table, TableBody, TableHeader, TableRow, Td, Th } from "../../components/table";
import { Segmented } from "../../components/toggles";
import { cx } from "../../lib/cx";
import { formatNumber, relativeTime } from "../../lib/format";
import { ArticleStatusBadge } from "./article-status-badge";
import { ShortcutHint } from "../../shortcuts/shortcut-hint";

type StatusFilter = "all" | ArticleStatus;

function readStatusFilter(value: string | null): StatusFilter {
  if (value === "published" || value === "draft") {
    return value;
  }
  return "all";
}

/** Builds /kb with the chosen category and status in the query string. */
function kbPath(categoryId: string | null, status: StatusFilter): string {
  const params = new URLSearchParams();
  if (categoryId) {
    params.set("category", categoryId);
  }
  if (status !== "all") {
    params.set("status", status);
  }
  const query = params.toString();
  return query ? `/kb?${query}` : "/kb";
}

function filterByStatus(articles: KbArticle[], status: StatusFilter): KbArticle[] {
  if (status === "all") {
    return articles;
  }
  const matching: KbArticle[] = [];
  for (const article of articles) {
    if (article.status === status) {
      matching.push(article);
    }
  }
  return matching;
}

/** The help centre's articles. Category and status filters live in the URL (?category=, ?status=). */
export function KnowledgeBasePage() {
  const { t } = useTranslation("kb");
  const [searchParams] = useSearchParams();
  const categoryId = searchParams.get("category");
  const status = readStatusFilter(searchParams.get("status"));

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 p-6 max-md:px-4">
      <PageHeader
        title={t("common:nav.knowledgeBase")}
        description={t("page.description")}
        actions={
          <>
            <HelpCentreButton />
            <ButtonLink variant="primary" to="/kb/articles/new" icon={<Plus className="size-4" aria-hidden="true" />}>
              {t("page.newArticle")}
              <ShortcutHint actionId="create.article" />
            </ButtonLink>
          </>
        }
      />
      <div className="grid items-start gap-6 md:grid-cols-[220px_1fr]">
        <CategoryList selectedCategoryId={categoryId} status={status} />
        <ArticleSection categoryId={categoryId} status={status} />
      </div>
    </div>
  );
}

/** Opens the public help centre in a new tab. */
function HelpCentreButton() {
  const { t } = useTranslation("kb");
  const workspace = useWorkspace();
  const icon = <ExternalLink className="size-4" aria-hidden="true" />;

  // Until the workspace has loaded there is no address to open, so the button waits.
  if (!workspace.data) {
    return (
      <>
        {workspace.isError ? <InlineMessage tone="error">{t("page.helpCentreFailed")}</InlineMessage> : null}
        <Button icon={icon} loading={workspace.isPending} disabled>
          {t("page.viewHelpCentre")}
        </Button>
      </>
    );
  }
  return (
    <ButtonLink href={workspace.data.helpCentreUrl} icon={icon}>
      {t("page.viewHelpCentre")}
    </ButtonLink>
  );
}

// ---------- Categories ----------

function CategoryList({ selectedCategoryId, status }: { selectedCategoryId: string | null; status: StatusFilter }) {
  const { t } = useTranslation("kb");
  const categories = useKbCategories();

  if (categories.isPending) {
    return (
      <div className="flex flex-col gap-2 rounded-panel border border-line bg-surface p-3" aria-busy="true">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
      </div>
    );
  }
  if (categories.isError || !categories.data) {
    return <SectionError what={t("categories.what")} onRetry={() => void categories.refetch()} retrying={categories.isFetching} />;
  }
  if (categories.data.length === 0) {
    return <EmptyCard icon={<FolderOpen className="size-5" />} title={t("categories.emptyTitle")} body={t("categories.emptyBody")} className="py-8" />;
  }

  const categoryList = categories.data;
  let totalCount = 0;
  for (const category of categoryList) {
    totalCount += category.articleCount;
  }

  return (
    <nav aria-label={t("categories.label")} className="rounded-panel border border-line bg-surface p-2">
      <ul className="flex flex-col gap-0.5">
        <li>
          <CategoryLink to={kbPath(null, status)} name={t("categories.all")} count={totalCount} selected={selectedCategoryId === null} />
        </li>
        {categoryList.map((category) => (
          <li key={category.id}>
            <CategoryLink to={kbPath(category.id, status)} name={category.name} count={category.articleCount} selected={category.id === selectedCategoryId} />
          </li>
        ))}
      </ul>
    </nav>
  );
}

function CategoryLink({ to, name, count, selected }: { to: string; name: string; count: number; selected: boolean }) {
  return (
    <Link
      to={to}
      aria-current={selected ? "true" : undefined}
      className={cx(
        "flex items-center justify-between gap-2 rounded-control px-3 py-2 text-sm transition-colors",
        selected ? "bg-brand-50 font-medium text-brand-ink" : "text-text hover:bg-sunken",
      )}
    >
      <span className="truncate">{name}</span>
      <span className="text-xs text-muted tabular-nums">{formatNumber(count)}</span>
    </Link>
  );
}

// ---------- Articles ----------

function ArticleSection({ categoryId, status }: { categoryId: string | null; status: StatusFilter }) {
  const { t } = useTranslation("kb");
  const navigate = useNavigate();
  const articles = useKbArticles(categoryId);

  const statusOptions: Array<{ value: StatusFilter; label: string }> = [
    { value: "all", label: t("filter.all") },
    { value: "published", label: t("filter.published") },
    { value: "draft", label: t("filter.draft") },
  ];

  return (
    <section aria-label={t("list.label")} className="flex min-w-0 flex-col gap-3">
      <div>
        <Segmented value={status} onChange={(next) => navigate(kbPath(categoryId, next))} options={statusOptions} label={t("filter.label")} />
      </div>
      <ArticleListBody
        articles={articles.data}
        categoryId={categoryId}
        status={status}
        isPending={articles.isPending}
        isError={articles.isError}
        retry={() => void articles.refetch()}
        retrying={articles.isFetching}
      />
    </section>
  );
}

interface ArticleListBodyProps {
  articles: KbArticle[] | undefined;
  categoryId: string | null;
  status: StatusFilter;
  isPending: boolean;
  isError: boolean;
  retry: () => void;
  retrying: boolean;
}

function ArticleListBody({ articles, categoryId, status, isPending, isError, retry, retrying }: ArticleListBodyProps) {
  const { t } = useTranslation("kb");

  if (isPending) {
    return <LoadingCard rows={6} />;
  }
  if (isError || !articles) {
    return <SectionError what={t("list.what")} onRetry={retry} retrying={retrying} />;
  }

  const visibleArticles = filterByStatus(articles, status);
  if (visibleArticles.length > 0) {
    return <ArticleTable articles={visibleArticles} />;
  }

  const hasFilters = categoryId !== null || status !== "all";
  if (hasFilters) {
    return (
      <EmptyCard
        icon={<BookOpen className="size-5" />}
        title={t("list.emptyFiltered.title")}
        body={t("list.emptyFiltered.body")}
        action={<ButtonLink to="/kb">{t("list.emptyFiltered.action")}</ButtonLink>}
      />
    );
  }
  return (
    <EmptyCard
      icon={<BookOpen className="size-5" />}
      title={t("list.empty.title")}
      body={t("list.empty.body")}
      action={<ButtonLink to="/kb/articles/new">{t("list.empty.action")}</ButtonLink>}
    />
  );
}

function ArticleTable({ articles }: { articles: KbArticle[] }) {
  const { t } = useTranslation("kb");

  return (
    <Table caption={t("list.label")}>
      <TableHeader>
        <Th>{t("list.columns.title")}</Th>
        <Th>{t("list.columns.status")}</Th>
        <Th align="right">{t("list.columns.views")}</Th>
        <Th>{t("list.columns.updated")}</Th>
        <Th>{t("list.columns.author")}</Th>
      </TableHeader>
      <TableBody>
        {articles.map((article) => (
          <ArticleRow key={article.id} article={article} />
        ))}
      </TableBody>
    </Table>
  );
}

function ArticleRow({ article }: { article: KbArticle }) {
  const { t } = useTranslation("kb");

  return (
    <TableRow linked>
      <Td className="w-full max-w-0">
        <RowLink to={`/kb/articles/${article.id}`} className="block truncate">
          {article.title}
        </RowLink>
      </Td>
      <Td>
        <ArticleStatusBadge status={article.status} />
      </Td>
      <Td align="right" numeric>
        {formatNumber(article.views)}
      </Td>
      <Td muted nowrap>
        {relativeTime(article.updatedAt, t)}
      </Td>
      <Td nowrap>{article.authorName}</Td>
    </TableRow>
  );
}
