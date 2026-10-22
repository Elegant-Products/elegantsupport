import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { Smile } from "lucide-react";
import type { CustomerRating } from "../../../../shared/types";
import { useCustomerRatings } from "../../../api/queries";
import { Panel } from "../../../components/layout";
import { RatingBadge } from "../../../components/rating-badge";
import { EmptyState, SectionError, SkeletonRows } from "../../../components/states";
import { formatDateTime, relativeTime } from "../../../lib/format";
import { ticketPath } from "../../inbox/links";

/** Every satisfaction rating the customer has given, newest first. Each opens its conversation. */
export function CustomerRatingsPanel({ customerId }: { customerId: string }) {
  const { t } = useTranslation("satisfaction");
  const ratings = useCustomerRatings(customerId);

  if (ratings.isPending) {
    return (
      <Panel title={t("customer.title")}>
        <SkeletonRows rows={2} />
      </Panel>
    );
  }
  if (ratings.isError) {
    return <SectionError what={t("customer.what")} onRetry={() => void ratings.refetch()} retrying={ratings.isFetching} />;
  }

  const ratingList = ratings.data;
  if (ratingList.length === 0) {
    return (
      <Panel title={t("customer.title")}>
        <EmptyState icon={<Smile className="size-5" />} title={t("customer.emptyTitle")} body={t("customer.emptyBody")} className="py-6" />
      </Panel>
    );
  }

  return (
    <Panel title={t("customer.title")} description={t("customer.count", { count: ratingList.length })}>
      <ul className="-my-2 flex flex-col divide-y divide-line">
        {ratingList.map((rating) => (
          <RatingItem key={rating.ticketId} rating={rating} />
        ))}
      </ul>
    </Panel>
  );
}

function RatingItem({ rating }: { rating: CustomerRating }) {
  const { t } = useTranslation("satisfaction");
  return (
    <li>
      <Link to={ticketPath(rating.ticketId, rating.ticketStatus, rating.ticketSnoozedUntil)} className="flex flex-col gap-1.5 py-3 hover:text-brand-ink">
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <RatingBadge score={rating.score} />
          <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink">
            {t("customer.ticket", { number: rating.ticketNumber, subject: rating.ticketSubject })}
          </span>
          <time dateTime={rating.ratedAt} title={formatDateTime(rating.ratedAt)} className="shrink-0 text-xs text-muted">
            {relativeTime(rating.ratedAt, t)}
          </time>
        </span>
        {rating.comment !== "" ? <span className="text-[13px] break-words text-text">{t("quote", { comment: rating.comment })}</span> : null}
      </Link>
    </li>
  );
}
