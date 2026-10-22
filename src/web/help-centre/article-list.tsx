import { Link } from "react-router";
import type { HelpCentreArticleSummary } from "../../shared/types";
import { RowList } from "../components/layout";
import { Highlight } from "../search/highlight";
import { helpCentreLink, helpCentrePaths } from "./paths";

interface ArticleListProps {
  articles: HelpCentreArticleSummary[];
  /** On the search page, the words to mark in each title and excerpt. */
  query?: string;
  /** Search results say which collection each article is in. */
  showCollection?: boolean;
}

/** Articles as rows: the title as a link, then its opening words. */
export function ArticleList({ articles, query = "", showCollection = false }: ArticleListProps) {
  return (
    <RowList>
      {articles.map((article) => (
        <li key={article.id} className="flex flex-col gap-1 px-5 py-4">
          <Link to={helpCentreLink(helpCentrePaths.article(article.slug))} className="font-medium text-ink hover:text-brand-ink hover:underline">
            <Highlight text={article.title} query={query} />
          </Link>
          <p className="text-[13px] text-muted">
            <Highlight text={article.excerpt} query={query} />
          </p>
          {showCollection ? <p className="text-xs text-faint">{article.collectionName}</p> : null}
        </li>
      ))}
    </RowList>
  );
}
