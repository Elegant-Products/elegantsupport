import { useTranslation } from "react-i18next";
import type { Message, Ticket } from "../../../shared/types";
import { ratingOf } from "../../../shared/satisfaction";
import { PropertyRow } from "../../components/property-list";
import { RatingBadge } from "../../components/rating-badge";
import { formatDateTime, relativeTime } from "../../lib/format";

/** How a customer's satisfaction rating shows to agents: as a line in the thread, and as a row on the Overview card. */

/** "Tom Becker rated the conversation [Good] · 3 days ago", with their comment under it. */
export function RatingEventLine({ message }: { message: Message }) {
  const { t } = useTranslation("satisfaction");
  if (!message.rating) {
    return null;
  }
  const comment = message.rating.comment;
  return (
    <div className="flex flex-col items-center gap-1.5 text-center">
      <p className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-xs text-muted">
        <span>{t("event", { name: message.authorName })}</span>
        <RatingBadge score={message.rating.score} />
        <span aria-hidden="true">·</span>
        <time dateTime={message.createdAt} title={formatDateTime(message.createdAt)}>
          {relativeTime(message.createdAt, t)}
        </time>
      </p>
      {comment !== "" ? <p className="max-w-md text-[13px] break-words text-text">{t("quote", { comment })}</p> : null}
    </div>
  );
}

/** The Overview card's Rating row, with the comment under it. Nothing until the customer rates the conversation. */
export function TicketRatingRow({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation("satisfaction");
  const rated = ratingOf(ticket.messages);
  if (!rated) {
    return null;
  }
  const comment = rated.rating.comment;
  return (
    <div>
      <PropertyRow label={t("overview.rating")}>
        <RatingBadge score={rated.rating.score} />
      </PropertyRow>
      {comment !== "" ? <p className="px-2.5 pb-2.5 text-[13px] break-words text-text">{t("quote", { comment })}</p> : null}
    </div>
  );
}
