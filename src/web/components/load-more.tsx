import { useTranslation } from "react-i18next";
import { Button } from "./button";
import { InlineMessage } from "./states";

interface LoadMoreProps {
  /** How many items are on screen, and how many the whole list has. */
  shown: number;
  total: number;
  hasMore: boolean;
  loading: boolean;
  /** The last "Load more" failed; the button stays so the agent can try again. */
  failed: boolean;
  onLoadMore: () => void;
}

/** The end of a paged list: how much of it is shown, and a button for the next page while there is one. */
export function LoadMore({ shown, total, hasMore, loading, failed, onLoadMore }: LoadMoreProps) {
  const { t } = useTranslation();
  if (!hasMore) {
    return null;
  }
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-4">
      <p className="text-sm text-muted">{t("list.shownOf", { shown, total })}</p>
      {failed ? <InlineMessage tone="error">{t("list.loadMoreFailed")}</InlineMessage> : null}
      <Button onClick={onLoadMore} loading={loading}>
        {t("list.loadMore")}
      </Button>
    </div>
  );
}
