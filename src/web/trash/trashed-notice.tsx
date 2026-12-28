import { useTranslation } from "react-i18next";
import { Callout } from "../components/callout";
import { useDaysLeft } from "./days-left";

interface TrashedNoticeProps {
  trashedAt: string;
  /** "This conversation is in Trash", and so on. */
  title: string;
}

/** Says a record opened from Trash is in Trash, and for how long. Its page shows RestoreButton in the header. */
export function TrashedNotice({ trashedAt, title }: TrashedNoticeProps) {
  const { t } = useTranslation("trash");
  const days = useDaysLeft(trashedAt);
  let body = t("notice.daysLeft", { count: days });
  if (days === 0) {
    body = t("notice.today");
  }

  return (
    <Callout tone="warn" title={title}>
      <p>{body}</p>
    </Callout>
  );
}
