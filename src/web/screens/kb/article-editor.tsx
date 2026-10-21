import type { ReactNode } from "react";
import { useParams } from "react-router";
import { useTranslation } from "react-i18next";
import { FileX } from "lucide-react";
import type { KbCategory } from "../../../shared/types";
import { ApiError } from "../../api";
import { useKbArticle, useKbCategories } from "../../api/queries";
import { ButtonLink } from "../../components/button";
import { BackLink, Card } from "../../components/layout";
import { EmptyState, SectionError, Skeleton } from "../../components/states";
import { ArticleForm } from "./article-form";

const pageClass = "mx-auto flex max-w-3xl flex-col gap-6 p-6";

function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

/** Write a new article (/kb/articles/new) or edit one (/kb/articles/:articleId). */
export function ArticleEditorPage() {
  const { t } = useTranslation("kb");
  const params = useParams();
  const articleId = params.articleId;

  return (
    <div className={pageClass}>
      <BackLink to="/kb">{t("editor.back")}</BackLink>
      {articleId ? <ExistingArticle articleId={articleId} /> : <NewArticle />}
    </div>
  );
}

function NewArticle() {
  const categories = useKbCategories();
  return (
    <CategoriesGate categories={categories}>{(loadedCategories) => <ArticleForm key="new" article={null} categories={loadedCategories} />}</CategoriesGate>
  );
}

function ExistingArticle({ articleId }: { articleId: string }) {
  const { t } = useTranslation("kb");
  const article = useKbArticle(articleId);
  const categories = useKbCategories();

  // isPending means no article has loaded yet. Once one has, a failed refresh keeps showing it (e.g. right after deleting).
  if (article.isPending) {
    return <EditorSkeleton />;
  }
  if (!article.data && isNotFound(article.error)) {
    return (
      <Card>
        <EmptyState
          icon={<FileX className="size-5" />}
          title={t("editor.notFound.title")}
          body={t("editor.notFound.body")}
          action={<ButtonLink to="/kb">{t("editor.notFound.action")}</ButtonLink>}
        />
      </Card>
    );
  }
  if (!article.data) {
    return <SectionError what={t("editor.what")} onRetry={() => void article.refetch()} retrying={article.isFetching} />;
  }

  const loadedArticle = article.data;
  return (
    <CategoriesGate categories={categories}>
      {(loadedCategories) => <ArticleForm key={loadedArticle.id} article={loadedArticle} categories={loadedCategories} />}
    </CategoriesGate>
  );
}

interface CategoriesGateProps {
  categories: ReturnType<typeof useKbCategories>;
  children: (categories: KbCategory[]) => ReactNode;
}

/** Shows the form only once the category list is here, because the Category field needs it. */
function CategoriesGate({ categories, children }: CategoriesGateProps) {
  const { t } = useTranslation("kb");

  if (categories.isPending) {
    return <EditorSkeleton />;
  }
  if (categories.isError || !categories.data) {
    return <SectionError what={t("editor.categoriesWhat")} onRetry={() => void categories.refetch()} retrying={categories.isFetching} />;
  }
  return <>{children(categories.data)}</>;
}

function EditorSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true">
      <Skeleton className="h-7 w-48" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-72 w-full" />
    </div>
  );
}
