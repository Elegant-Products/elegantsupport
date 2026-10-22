import { useTranslation } from "react-i18next";
import { RotateCcw } from "lucide-react";
import { Button } from "../components/button";
import { Callout } from "../components/callout";
import { InlineMessage } from "../components/states";
import { useDaysLeft } from "./days-left";
import { useTrashActions, type TrashTarget } from "./use-trash-actions";

interface TrashedNoticeProps {
  target: TrashTarget;
  trashedAt: string;
  /** "This conversation is in Trash", and so on. */
  title: string;
}

/** Shown in place of the editing controls when a record in Trash is opened by its address. */
export function TrashedNotice({ target, trashedAt, title }: TrashedNoticeProps) {
  const { t } = useTranslation("trash");
  const trash = useTrashActions();
  const days = useDaysLeft(trashedAt);
  let body = t("notice.daysLeft", { count: days });
  if (days === 0) {
    body = t("notice.today");
  }

  return (
    <Callout tone="warn" title={title}>
      <div className="flex flex-col items-start gap-3">
        <p>{body}</p>
        <Button size="small" icon={<RotateCcw className="size-4" aria-hidden="true" />} onClick={() => void trash.restore(target)} loading={trash.isRestoring}>
          {t("actions.restore")}
        </Button>
        {trash.error ? <InlineMessage tone="error">{trash.error}</InlineMessage> : null}
      </div>
    </Callout>
  );
}
