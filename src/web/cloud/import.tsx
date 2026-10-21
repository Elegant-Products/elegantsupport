import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SectionPage } from "../components/section-layout";
import { Download } from "lucide-react";
import type { ImportSource } from "../../shared/types";
import { Button } from "../components/button";
import { Panel } from "../components/layout";
import { EmptyState, SectionError, SkeletonRows } from "../components/states";
import { ConnectImportModal } from "./import-connect-modal";
import { JobRow } from "./import-job-row";
import { findSource, sources, type SourceConfig } from "./import-sources";
import { useImportJobs } from "./queries";

/** Settings > Import: copy tickets and customers over from another helpdesk. */
export function ImportSettings() {
  const { t } = useTranslation("cloud");
  const [connecting, setConnecting] = useState<SourceConfig | null>(null);

  return (
    <SectionPage title={t("import.title")} description={t("import.description")}>
      <SourcesPanel onConnect={setConnecting} />
      <JobsPanel onRetry={(sourceId) => setConnecting(findSource(sourceId))} />
      <ConnectImportModal source={connecting} onClose={() => setConnecting(null)} />
    </SectionPage>
  );
}

// ---------- Where to import from ----------

function SourcesPanel({ onConnect }: { onConnect: (source: SourceConfig) => void }) {
  const { t } = useTranslation("cloud");
  const jobs = useImportJobs();

  function isRunning(sourceId: ImportSource): boolean {
    const allJobs = jobs.data ?? [];
    return allJobs.some((job) => job.source === sourceId && job.status === "running");
  }

  return (
    <Panel title={t("import.sources.title")} description={t("import.sources.migrationHelp")}>
      <ul className="grid grid-cols-2 gap-3 max-md:grid-cols-1">
        {sources.map((source) => (
          <li key={source.id} className="flex items-center justify-between gap-3 rounded-control border border-line p-4">
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="font-medium text-ink">{source.name}</p>
              <p className="text-[13px] text-muted">{t(source.needsSubdomain ? "import.sources.needsSubdomainAndKey" : "import.sources.needsKey")}</p>
            </div>
            <Button disabled={isRunning(source.id)} onClick={() => onConnect(source)}>
              {isRunning(source.id) ? t("import.sources.running") : t("import.sources.connect")}
            </Button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

// ---------- Import history ----------

function JobsPanel({ onRetry }: { onRetry: (sourceId: ImportSource) => void }) {
  const { t } = useTranslation("cloud");
  const jobs = useImportJobs();

  return (
    <Panel title={t("import.jobs.title")}>
      {jobs.isPending ? <SkeletonRows rows={2} /> : null}
      {jobs.isError ? <SectionError what={t("import.jobs.title")} onRetry={() => void jobs.refetch()} retrying={jobs.isFetching} /> : null}
      {jobs.data && jobs.data.length === 0 ? (
        <EmptyState icon={<Download className="size-5" />} title={t("import.jobs.emptyTitle")} body={t("import.jobs.emptyBody")} />
      ) : null}
      {jobs.data && jobs.data.length > 0 ? (
        <ul className="flex flex-col divide-y divide-line">
          {jobs.data.map((job) => (
            <li key={job.id} className="py-4 first:pt-0 last:pb-0">
              <JobRow job={job} onRetry={onRetry} />
            </li>
          ))}
        </ul>
      ) : null}
    </Panel>
  );
}
