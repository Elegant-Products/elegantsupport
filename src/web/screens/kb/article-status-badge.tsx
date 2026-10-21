import { useTranslation } from "react-i18next";
import type { ArticleStatus } from "../../../shared/types";
import { Badge } from "../../components/badges";

/** "Draft" or "Published". */
export function ArticleStatusBadge({ status }: { status: ArticleStatus }) {
  const { t } = useTranslation("kb");
  const tone = status === "published" ? "success" : "neutral";
  return <Badge tone={tone}>{t(`status.${status}`)}</Badge>;
}
