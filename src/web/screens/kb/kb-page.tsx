import { useNavigate, useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import { BookOpen, Plus } from "lucide-react";
import type { ArticleStatus, KbArticle } from "../../../shared/types";
import { useKbArticles } from "../../api/queries";
import { ButtonLink } from "../../components/button";
import { EmptyCard, LoadingCard, PageFrame, PageHeader } from "../../components/layout";
import { SectionError } from "../../components/states";
import { RowLink, Table, TableBody, TableHeader, TableRow, Td, Th } from "../../components/table";
import { Segmented } from "../../components/toggles";
import { formatNumber, relativeTime } from "../../lib/format";
import { HelpfulCell } from "./helpful-votes";
import { ArticleStatusBadge } from "./article-status-badge";
import { ShortcutHint } from "../../shortcuts/shortcut-hint";
import { HelpCentreLink } from "../../help-centre/help-centre-link";
import { helpCentrePaths } from "../../../shared/help-centre";
import { useCan } from "../../lib/permissions";
import { CategoryList } from "./category-list";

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
  const canEdit = useCan("editKnowledgeBase");
  const [searchParams] = useSearchParams();
  const categoryId = searchParams.get("category");
  const status = readStatusFilter(searchParams.get("status"));

  return (
    <PageFrame>
      <PageHeader
        title={t("common:nav.knowledgeBase")}
        description={t("page.description")}
        actions={
          <>
            <HelpCentreLink path={helpCentrePaths.home} label={t("page.viewHelpCentre")} />
            {canEdit ? (
              <ButtonLink variant="primary" to="/kb/articles/new" icon={<Plus className="size-4" aria-hidden="true" />}>
                {t("page.newArticle")}
                <ShortcutHint actionId="create.article" />
              </ButtonLink>
            ) : null}
          </>
        }
      />
      <div className="grid grid-cols-1 items-start gap-6 @xl:grid-cols-[220px_1fr]">
        <CategoryList selectedCategoryId={categoryId} pathFor={(category) => kbPath(category, status)} />
        <ArticleSection categoryId={categoryId} status={status} />
      </div>
    </PageFrame>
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
  const canEdit = useCan("editKnowledgeBase");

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
      action={canEdit ? <ButtonLink to="/kb/articles/new">{t("list.empty.action")}</ButtonLink> : undefined}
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
        <Th align="right">{t("list.columns.helpful")}</Th>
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
      <Td align="right" numeric nowrap>
        <HelpfulCell votes={article.helpfulVotes} />
      </Td>
      <Td muted nowrap>
        {relativeTime(article.updatedAt, t)}
      </Td>
      <Td nowrap>{article.authorName}</Td>
    </TableRow>
  );
}
