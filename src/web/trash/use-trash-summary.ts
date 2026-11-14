import { useTranslation } from "react-i18next";
import { TRASH_RETENTION_DAYS } from "../../shared/trash";
import { useTrashLists } from "../api/queries";
import { useAllowedTrashKinds } from "../lib/permissions";

/** The Trash page's header line, over the kinds the agent can manage: how much is in Trash and when it goes, or that Trash is empty. */
export function useTrashSummary(): string {
  const { t } = useTranslation("trash");
  const lists = useTrashLists(useAllowedTrashKinds().map((display) => display.kind));
  const retention = t("retention", { count: TRASH_RETENTION_DAYS });

  let total = 0;
  for (const list of lists) {
    if (!list.data) {
      // Until every kind has loaded, the count would be wrong; the retention rule is still true.
      return retention;
    }
    total += list.data.length;
  }
  if (total === 0) {
    return t("empty");
  }
  return `${t("summary", { count: total })} ${retention}`;
}
