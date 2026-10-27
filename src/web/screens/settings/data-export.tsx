import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Archive, Download } from "lucide-react";
import { DATA_EXPORT_KEEP_DAYS, dataExportFileName } from "../../../shared/data-export";
import type { DataExport } from "../../../shared/types";
import { dataExportUrl } from "../../api";
import { hasRunningExport, useDataExports, useStartDataExport, useWorkspace } from "../../api/queries";
import { Badge } from "../../components/badges";
import { Button, DownloadLink } from "../../components/button";
import { Panel } from "../../components/layout";
import { ProgressBar } from "../../components/progress-bar";
import { SectionPage } from "../../components/section-layout";
import { EmptyState, InlineMessage, SectionError, SkeletonRows } from "../../components/states";
import { useToast } from "../../components/toast";
import { formatBytes, formatDate, formatNumber, relativeTime } from "../../lib/format";
import { errorMessage } from "../../lib/validation";

/** Settings → Export data: a copy of everything the workspace holds, as a ZIP to download. */
export function DataExportSettings() {
  const { t } = useTranslation("data-export");
  return (
    <SectionPage title={t("nav")} description={t("description")}>
      <StartExportPanel />
      <ExportsPanel />
    </SectionPage>
  );
}

// ---------- Starting one ----------

function StartExportPanel() {
  const { t } = useTranslation("data-export");
  const { showToast } = useToast();
  const dataExports = useDataExports();
  const startExport = useStartDataExport();
  const running = hasRunningExport(dataExports.data);

  function start() {
    startExport.mutate(undefined, { onSuccess: () => showToast(t("start.started")) });
  }

  let buttonLabel = t("start.button");
  if (running) {
    buttonLabel = t("start.running");
  }

  return (
    <Panel title={t("start.title")} description={t("start.description")}>
      <div className="flex flex-col items-start gap-3">
        <p className="text-muted">{t("start.keep", { count: DATA_EXPORT_KEEP_DAYS })}</p>
        <Button variant="primary" disabled={running} loading={startExport.isPending} onClick={start}>
          {buttonLabel}
        </Button>
        {startExport.error ? <InlineMessage tone="error">{errorMessage(startExport.error, t("start.failed"))}</InlineMessage> : null}
      </div>
    </Panel>
  );
}

// ---------- The exports so far ----------

function ExportsPanel() {
  const { t } = useTranslation("data-export");
  const dataExports = useDataExports();

  return (
    <Panel title={t("list.title")}>
      {dataExports.isPending ? <SkeletonRows rows={2} /> : null}
      {dataExports.isError ? <SectionError what={t("list.title")} onRetry={() => void dataExports.refetch()} retrying={dataExports.isFetching} /> : null}
      {dataExports.data && dataExports.data.length === 0 ? (
        <EmptyState icon={<Archive className="size-5" aria-hidden="true" />} title={t("list.emptyTitle")} body={t("list.emptyBody")} />
      ) : null}
      {dataExports.data && dataExports.data.length > 0 ? (
        <ul className="flex flex-col divide-y divide-line">
          {dataExports.data.map((dataExport) => (
            <li key={dataExport.id} className="py-4 first:pt-0 last:pb-0">
              <ExportRow dataExport={dataExport} />
            </li>
          ))}
        </ul>
      ) : null}
    </Panel>
  );
}

/** One export: progress while it runs, the download once it is ready, the reason when it failed. */
function ExportRow({ dataExport }: { dataExport: DataExport }) {
  if (dataExport.status === "running") {
    return <RunningExport dataExport={dataExport} />;
  }
  if (dataExport.status === "failed") {
    return <FailedExport dataExport={dataExport} />;
  }
  return <ReadyExport dataExport={dataExport} />;
}

function ExportHeading({ dataExport, badge }: { dataExport: DataExport; badge: ReactNode }) {
  const { t } = useTranslation("data-export");
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-col">
        <p className="font-medium text-ink">{t("list.startedBy", { name: dataExport.startedByName })}</p>
        <p className="text-[13px] text-muted">{relativeTime(dataExport.startedAt, t)}</p>
      </div>
      {badge}
    </div>
  );
}

function percentDone(dataExport: DataExport): number {
  if (dataExport.conversationsTotal === 0) {
    return 0;
  }
  return Math.min(100, Math.round((dataExport.conversationsDone / dataExport.conversationsTotal) * 100));
}

function RunningExport({ dataExport }: { dataExport: DataExport }) {
  const { t } = useTranslation("data-export");
  const progress = t("list.progress", {
    count: dataExport.conversationsTotal,
    done: formatNumber(dataExport.conversationsDone),
    total: formatNumber(dataExport.conversationsTotal),
  });
  return (
    <div className="flex flex-col gap-3">
      <ExportHeading dataExport={dataExport} badge={<Badge tone="info">{t("statuses.running")}</Badge>} />
      <ProgressBar percent={percentDone(dataExport)} label={t("list.progressLabel")} />
      <p className="text-[13px] text-ink">{progress}</p>
    </div>
  );
}

function ReadyExport({ dataExport }: { dataExport: DataExport }) {
  const { t } = useTranslation("data-export");
  const workspace = useWorkspace();
  const size = formatBytes(dataExport.sizeBytes ?? 0);
  const workspaceName = workspace.data?.name ?? t("list.workspaceFallback");
  const fileName = dataExportFileName(workspaceName, dataExport.startedAt);

  let details = size;
  if (dataExport.expiresAt) {
    details = t("list.ready", { size, date: formatDate(dataExport.expiresAt) });
  }

  return (
    <div className="flex flex-col gap-3">
      <ExportHeading dataExport={dataExport} badge={<Badge tone="success">{t("statuses.completed")}</Badge>} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-text">{details}</p>
        <DownloadLink
          href={dataExportUrl(dataExport)}
          fileName={fileName}
          label={t("list.downloadLabel", { fileName, size })}
          icon={<Download className="size-4" aria-hidden="true" />}
        >
          {t("list.download")}
        </DownloadLink>
      </div>
    </div>
  );
}

function FailedExport({ dataExport }: { dataExport: DataExport }) {
  const { t } = useTranslation("data-export");
  return (
    <div className="flex flex-col gap-2">
      <ExportHeading dataExport={dataExport} badge={<Badge tone="danger">{t("statuses.failed")}</Badge>} />
      <InlineMessage tone="error">{dataExport.error ?? t("list.failedFallback")}</InlineMessage>
    </div>
  );
}
