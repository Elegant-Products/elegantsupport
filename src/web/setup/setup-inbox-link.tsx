import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { ChevronRight } from "lucide-react";
import { useSetupChecklist } from "../api/queries";
import { ProgressRing } from "../components/progress-ring";
import { cx } from "../lib/cx";
import { useSetupProgress } from "./use-setup-progress";

/**
 * A row at the top of the ticket list that opens the setup checklist. The
 * inbox shows the checklist beside the list on wider screens; on a phone only
 * one pane fits, so this is how the checklist stays within reach. Like the
 * sidebar ring, it shows until the agent hides the checklist, and stays out
 * of the way while it loads or can't load.
 */
export function SetupInboxLink({ className }: { className?: string }) {
  const { t } = useTranslation("setup");
  const checklist = useSetupChecklist();
  const progress = useSetupProgress();

  if (!checklist.data || checklist.data.dismissed || progress.status !== "ready") {
    return null;
  }

  return (
    <Link to="/setup" className={cx("flex min-h-11 items-center gap-3 border-b border-line px-4 py-2 hover:bg-sunken", className)}>
      <ProgressRing done={progress.doneCount} total={progress.total} size={24} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium text-ink">{t("card.title")}</span>
        <span className="text-[13px] text-muted">{t("card.ringLabel", { done: progress.doneCount, total: progress.total })}</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
    </Link>
  );
}
