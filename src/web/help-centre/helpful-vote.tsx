import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { Button } from "../components/button";
import { InlineMessage } from "../components/states";
import { useHelpCentre } from "./help-centre-context";
import { useRateHelpCentreArticle } from "./queries";

type Answer = "yes" | "no";

/** "Was this helpful? Yes / No" under an article. A No offers Contact us, when the help centre shows it. */
export function HelpfulVote({ articleId }: { articleId: string }) {
  const { t } = useTranslation("helpCentre");
  const { site, openContact } = useHelpCentre();
  const rate = useRateHelpCentreArticle();
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [sending, setSending] = useState<Answer | null>(null);

  function vote(choice: Answer) {
    setSending(choice);
    rate.mutate(
      { articleId, helpful: choice === "yes" },
      {
        onSuccess: () => setAnswer(choice),
        onSettled: () => setSending(null),
      },
    );
  }

  if (answer === "yes") {
    return (
      <div role="status" className="rounded-panel border border-line bg-surface p-4 text-[13px] text-ink">
        {t("vote.thanks")}
      </div>
    );
  }

  if (answer === "no") {
    return (
      <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-line bg-surface p-4">
        <p className="text-[13px] text-ink">{t("vote.sorry")}</p>
        {site.contactUs ? (
          <Button size="small" variant="primary" onClick={() => openContact("")}>
            {t("contact.open")}
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-panel border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p id="help-centre-vote" className="text-[13px] font-medium text-ink">
          {t("vote.question")}
        </p>
        <div role="group" aria-labelledby="help-centre-vote" className="flex gap-2">
          <Button
            size="small"
            icon={<ThumbsUp className="size-4" aria-hidden="true" />}
            loading={sending === "yes"}
            disabled={sending !== null}
            onClick={() => vote("yes")}
          >
            {t("vote.yes")}
          </Button>
          <Button
            size="small"
            icon={<ThumbsDown className="size-4" aria-hidden="true" />}
            loading={sending === "no"}
            disabled={sending !== null}
            onClick={() => vote("no")}
          >
            {t("vote.no")}
          </Button>
        </div>
      </div>
      {rate.isError ? <InlineMessage tone="error">{t("vote.failed")}</InlineMessage> : null}
    </div>
  );
}
