import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { ChevronRight } from "lucide-react";
import type { Id, WidgetCollection } from "../../shared/types";
import { categoryIcons } from "../components/category-icons";
import { focusFirstButton } from "./focus";
import type { HomeActions } from "./home-actions";
import { ArticleRow, isQuestion, QuestionForm, SuggestedArticles, TabTitle } from "./home-parts";
import type { Collections } from "./use-widget-content";
import { WidgetBackButton, WidgetFailure, WidgetSpinner } from "./widget-ui";

interface HelpTabProps {
  actions: HomeActions;
  /** Null while the widget's settings turn articles off. */
  collections: Collections | null;
  /** The category whose articles show; null for the list of categories. */
  openCollectionId: Id | null;
  onOpenCollection: (collectionId: Id | null) => void;
}

/** Help: the help centre's categories and their articles, or the articles that match a question once one is typed. */
export function HelpTab({ actions, collections, openCollectionId, onOpenCollection }: HelpTabProps) {
  const { t } = useTranslation("widget");
  const searching = isQuestion(actions.question) && isQuestion(actions.suggestions.question);
  return (
    <div className="flex flex-col gap-3.5 p-[18px]">
      <TabTitle title={t("tabs.help")} />
      <QuestionForm actions={actions} />
      {searching ? (
        <Matches actions={actions} />
      ) : (
        <Browse actions={actions} collections={collections} openCollectionId={openCollectionId} onOpenCollection={onOpenCollection} />
      )}
    </div>
  );
}

function Matches({ actions }: { actions: HomeActions }) {
  const { t } = useTranslation("widget");
  const { articles, failed } = actions.suggestions;
  if (articles.length === 0 && !failed) {
    return <p className="text-[14px] text-widget-muted">{t("help.noMatches")}</p>;
  }
  return <SuggestedArticles actions={actions} />;
}

/** The categories, or one category's articles. */
function Browse({ actions, collections, openCollectionId, onOpenCollection }: HelpTabProps) {
  const { t } = useTranslation("widget");
  const browseRef = useRef<HTMLDivElement>(null);
  const shownCollectionId = useRef(openCollectionId);

  // The row that was pressed is gone: keep the keyboard's focus in the new list.
  useEffect(() => {
    if (shownCollectionId.current === openCollectionId) {
      return;
    }
    shownCollectionId.current = openCollectionId;
    if (browseRef.current) {
      focusFirstButton(browseRef.current);
    }
  }, [openCollectionId]);

  if (collections === null) {
    return null;
  }
  if (collections.state === "loading") {
    return (
      <p role="status" className="flex items-center gap-2 text-[14px] text-widget-muted">
        <WidgetSpinner />
        {t("help.loading")}
      </p>
    );
  }
  if (collections.state === "failed") {
    return <WidgetFailure message={t("help.failed")} brandColor={actions.brandColor} onRetry={collections.retry} />;
  }

  const openCollection = collections.data.find((collection) => collection.id === openCollectionId);
  return (
    <div ref={browseRef}>
      {openCollection ? (
        <CollectionArticles actions={actions} collection={openCollection} onBack={() => onOpenCollection(null)} />
      ) : (
        <CollectionList collections={collections.data} onOpen={onOpenCollection} />
      )}
    </div>
  );
}

function CollectionList({ collections, onOpen }: { collections: WidgetCollection[]; onOpen: (collectionId: Id) => void }) {
  const { t } = useTranslation("widget");
  return (
    <div className="flex flex-col">
      {collections.map((collection) => {
        const Icon = categoryIcons[collection.icon];
        return (
          <button
            key={collection.id}
            type="button"
            onClick={() => onOpen(collection.id)}
            className="flex items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-widget-sunken"
          >
            <Icon className="size-[18px] shrink-0 text-widget-muted" aria-hidden="true" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-[14px] font-semibold">{collection.name}</span>
              <span className="text-[13px] text-widget-muted">{t("help.articles", { count: collection.articles.length })}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-widget-muted" aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}

interface CollectionArticlesProps {
  actions: HomeActions;
  collection: WidgetCollection;
  onBack: () => void;
}

function CollectionArticles({ actions, collection, onBack }: CollectionArticlesProps) {
  return (
    <div className="flex flex-col gap-3">
      <WidgetBackButton onBack={onBack} />
      <h3 className="px-2 text-[16px] leading-snug font-semibold">{collection.name}</h3>
      <div className="flex flex-col">
        {collection.articles.map((article) => (
          <ArticleRow key={article.id} article={article} actions={actions} />
        ))}
      </div>
    </div>
  );
}
