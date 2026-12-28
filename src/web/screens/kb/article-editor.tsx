import type { ReactNode } from "react";
import { useParams } from "react-router";
import { useTranslation } from "react-i18next";
import { FileX } from "lucide-react";
import type { KbArticle, KbCategory } from "../../../shared/types";
import { useKbArticle, useKbCategories } from "../../api/queries";
import { ArticleText } from "../../components/article-text";
import { ButtonLink } from "../../components/button";
import { Card, PageFrame, PageHeader } from "../../components/layout";
import { EmptyState, SectionError, Skeleton } from "../../components/states";
import { isNotFound } from "../../lib/validation";
import { RestoreButton } from "../../trash/restore-button";
import { TrashedNotice } from "../../trash/trashed-notice";
import { ArticleForm } from "./article-form";

/** Write a new article (/kb/articles/new) or edit one (/kb/articles/:articleId). */
export function ArticleEditorPage() {
  const params = useParams();
  const articleId = params.articleId;

  return <PageFrame width="narrow">{articleId ? <ExistingArticle articleId={articleId} /> : <NewArticle />}</PageFrame>;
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

  // isPending means no article has loaded yet. Once one has, a failed refresh keeps showing it.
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
  if (loadedArticle.trashedAt !== null) {
    return <TrashedArticle article={loadedArticle} trashedAt={loadedArticle.trashedAt} />;
  }
  return (
    <CategoriesGate categories={categories}>
      {(loadedCategories) => <ArticleForm key={loadedArticle.id} article={loadedArticle} categories={loadedCategories} />}
    </CategoriesGate>
  );
}

/** An article in Trash, opened from there or by its address: its text to read, and Restore instead of the form. */
function TrashedArticle({ article, trashedAt }: { article: KbArticle; trashedAt: string }) {
  const { t } = useTranslation("trash");
  return (
    <>
      <PageHeader title={article.title} actions={<RestoreButton target={{ kind: "article", id: article.id, name: article.title }} />} />
      <TrashedNotice trashedAt={trashedAt} title={t("notice.article")} />
      <Card>
        <div className="p-5">
          <ArticleText markdown={article.body} />
        </div>
      </Card>
    </>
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
