import { useTranslation } from "react-i18next";
import { helpfulPercent, totalVotes } from "../../../shared/helpful-votes";
import type { HelpfulVotes } from "../../../shared/types";

/**
 * What readers answered to "Was this helpful?" on the help centre, for
 * agents: a column in the article list and a line on the editor.
 */

/** The article list's Helpful cell: "82% · 45", or "– · 0" before anyone has voted. Screen readers hear it in words. */
export function HelpfulCell({ votes }: { votes: HelpfulVotes }) {
  const { t } = useTranslation("kb");
  const percent = helpfulPercent(votes);
  const count = totalVotes(votes);
  let shown = "–";
  let spoken = t("list.noVotes");
  if (percent !== null) {
    shown = `${percent}%`;
    spoken = t("votes.stats", { percent, votes: t("votes.count", { count }) });
  }
  return (
    <span title={spoken}>
      <span aria-hidden="true">
        {shown}
        <span className="text-muted">{` · ${count}`}</span>
      </span>
      <span className="sr-only">{spoken}</span>
    </span>
  );
}

/** The editor's stats line: "82% found this helpful · 45 votes", or that nobody has voted yet. */
export function HelpfulStats({ votes }: { votes: HelpfulVotes }) {
  const { t } = useTranslation("kb");
  const percent = helpfulPercent(votes);
  if (percent === null) {
    return <>{t("votes.none")}</>;
  }
  return <>{t("votes.stats", { percent, votes: t("votes.count", { count: totalVotes(votes) }) })}</>;
}
