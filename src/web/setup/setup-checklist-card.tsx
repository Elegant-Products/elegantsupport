import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { Check, ChevronRight, X } from "lucide-react";
import { Button, IconButton } from "../components/button";
import { Card } from "../components/layout";
import { ProgressRing } from "../components/progress-ring";
import { errorMessage } from "../lib/validation";
import { InlineMessage, SectionError, Skeleton } from "../components/states";
import { WatchVideoButton } from "../components/video-dialog";
import { cx } from "../lib/cx";
import { setupTourVideo } from "./core-steps";
import { useHideSetupChecklist } from "./use-checklist-visibility";
import { useSetupProgress, type SetupProgress, type SetupStepState } from "./use-setup-progress";

/**
 * The first-run checklist: how far setup has come, and each step linked to
 * the screen where it's done. Steps tick themselves from the workspace's
 * data. The agent can hide it; `onHidden` runs once that is saved.
 */
export function SetupChecklistCard({ onHidden }: { onHidden?: () => void }) {
  const { t } = useTranslation("setup");
  const progress = useSetupProgress();

  if (progress.status === "pending") {
    return <ChecklistSkeleton />;
  }
  if (progress.status === "error") {
    return <SectionError what={t("card.what")} onRetry={progress.retry} retrying={progress.retrying} />;
  }
  return <Checklist progress={progress} onHidden={onHidden} />;
}

function Checklist({ progress, onHidden }: { progress: SetupProgress; onHidden?: () => void }) {
  const { t } = useTranslation("setup");
  const { hide, hiding, hideError } = useHideSetupChecklist(onHidden);

  return (
    <Card>
      <div className="flex items-start gap-3 border-b border-line px-5 py-4">
        <ProgressRing
          done={progress.doneCount}
          total={progress.total}
          size={36}
          label={t("card.ringLabel", { done: progress.doneCount, total: progress.total })}
        />
        <ChecklistHeading progress={progress} />
        <IconButton label={t("card.hide")} size="small" onClick={hide} disabled={hiding}>
          <X className="size-4" aria-hidden="true" />
        </IconButton>
      </div>
      {hideError ? (
        <div className="px-5 pt-3">
          <InlineMessage tone="error">{errorMessage(hideError, t("card.hideFailed"))}</InlineMessage>
        </div>
      ) : null}
      {/* Without the footer, the last row's hover stays inside the card's rounded corners. */}
      <ul className={cx("divide-y divide-line", !progress.allDone && "overflow-hidden rounded-b-panel")}>
        {progress.steps.map((state) => (
          <StepRow key={state.step.id} state={state} />
        ))}
      </ul>
      {progress.allDone ? (
        <div className="flex justify-end border-t border-line px-5 py-3">
          <Button variant="primary" size="small" onClick={hide} loading={hiding}>
            {t("card.hide")}
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

function ChecklistHeading({ progress }: { progress: SetupProgress }) {
  const { t } = useTranslation("setup");

  let title = t("card.title");
  let body = t("card.progress", { done: progress.doneCount, total: progress.total });
  if (progress.allDone) {
    title = t("card.doneTitle");
    body = t("card.doneBody");
  }

  const tourVideo = { youtubeId: setupTourVideo.youtubeId, title: t(setupTourVideo.titleKey) };

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
      <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
      <p className="text-[13px] text-muted">{body}</p>
      <div className="mt-1.5">
        <WatchVideoButton video={tourVideo} label={t("card.watchTour")} />
      </div>
    </div>
  );
}

function StepRow({ state }: { state: SetupStepState }) {
  const { t } = useTranslation("setup");
  const { step, done } = state;

  return (
    <li className="flex items-center transition-colors hover:bg-sunken">
      <Link to={step.path} className="flex min-w-0 flex-1 items-center gap-3 px-5 py-3">
        <StepMarker state={state} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={cx("font-medium", done ? "text-muted" : "text-ink")}>
            {t(step.titleKey)}
            {done ? <span className="sr-only"> ({t("card.stepDone")})</span> : null}
          </span>
          <span className="text-[13px] text-muted">{t(step.descriptionKey)}</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
      </Link>
      {step.video ? (
        <div className="shrink-0 pr-5">
          <WatchVideoButton video={{ youtubeId: step.video.youtubeId, title: t(step.video.titleKey) }} label={t("videos.watchHow")} />
        </div>
      ) : null}
    </li>
  );
}

/** A tick once the step is done; until then, the step's own icon. */
function StepMarker({ state }: { state: SetupStepState }) {
  if (state.done) {
    return (
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-success-bg text-success">
        <Check className="size-4" aria-hidden="true" />
      </span>
    );
  }
  const Icon = state.step.icon;
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-ink">
      <Icon className="size-4" aria-hidden="true" />
    </span>
  );
}

function ChecklistSkeleton() {
  return (
    <Card>
      <div className="flex flex-col gap-4 p-5" aria-busy="true">
        <div className="flex items-center gap-3">
          <Skeleton className="size-9 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-3/4" />
          </div>
        </div>
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    </Card>
  );
}
