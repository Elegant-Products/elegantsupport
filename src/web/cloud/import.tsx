import { useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Download } from "lucide-react";
import type { ImportJob, ImportSource } from "../../shared/types";
import { Badge } from "../components/badges";
import { Button } from "../components/button";
import { TextInput } from "../components/fields";
import { PageHeader, Panel } from "../components/layout";
import { Modal } from "../components/modal";
import { EmptyState, InlineMessage, SectionError, SkeletonRows } from "../components/states";
import { useToast } from "../components/toast";
import { formatNumber, relativeTime } from "../lib/format";
import { focusFirstError, hasErrors } from "../lib/validation";
import type { ImportCredentials } from "./api";
import { useImportJobs, useStartImport } from "./queries";

interface SourceConfig {
  id: ImportSource;
  /** Brand names are not translated. */
  name: string;
  needsSubdomain: boolean;
  /** What follows the subdomain in the account address, for the hint. */
  domain: string | null;
}

const sources: SourceConfig[] = [
  { id: "helpscout", name: "Help Scout", needsSubdomain: false, domain: null },
  { id: "fluentsupport", name: "FluentSupport", needsSubdomain: false, domain: null },
  { id: "freshdesk", name: "Freshdesk", needsSubdomain: true, domain: "freshdesk.com" },
  { id: "zendesk", name: "Zendesk", needsSubdomain: true, domain: "zendesk.com" },
];

function findSource(sourceId: ImportSource): SourceConfig {
  for (const source of sources) {
    if (source.id === sourceId) {
      return source;
    }
  }
  throw new Error(`Unknown import source: ${sourceId}`);
}

/** Settings > Import: copy tickets and customers over from another helpdesk. */
export function ImportSettings() {
  const { t } = useTranslation("cloud");
  const [connecting, setConnecting] = useState<SourceConfig | null>(null);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("import.title")} description={t("import.description")} />
      <SourcesPanel onConnect={setConnecting} />
      <JobsPanel onRetry={(sourceId) => setConnecting(findSource(sourceId))} />
      <ConnectImportModal source={connecting} onClose={() => setConnecting(null)} />
    </div>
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

// ---------- Connect modal ----------

const CONNECT_FORM_ID = "import-connect-form";
const SUBDOMAIN_FIELD_ID = "import-subdomain";
const API_KEY_FIELD_ID = "import-api-key";
/** In the order the fields appear on screen. */
const CONNECT_FIELD_IDS = { subdomain: SUBDOMAIN_FIELD_ID, apiKey: API_KEY_FIELD_ID };

interface ConnectImportModalProps {
  source: SourceConfig | null;
  onClose: () => void;
}

function ConnectImportModal({ source, onClose }: ConnectImportModalProps) {
  const { t } = useTranslation("cloud");
  const { showToast } = useToast();
  const startImport = useStartImport();

  function close() {
    startImport.reset();
    onClose();
  }

  function start(credentials: ImportCredentials) {
    if (!source) {
      return;
    }
    const name = source.name;
    startImport.mutate(
      { source: source.id, credentials },
      {
        onSuccess: () => {
          showToast(t("import.modal.started", { name }));
          close();
        },
      },
    );
  }

  const footer = (
    <>
      <Button onClick={close}>{t("common:actions.cancel")}</Button>
      <Button variant="primary" type="submit" form={CONNECT_FORM_ID} loading={startImport.isPending}>
        {t("import.modal.start")}
      </Button>
    </>
  );

  return (
    <Modal
      open={source !== null}
      onClose={close}
      title={t("import.modal.title", { name: source?.name ?? "" })}
      description={t("import.modal.description")}
      footer={footer}
    >
      {source ? <ConnectForm source={source} onSubmit={start} errorMessage={startImport.error?.message ?? null} /> : null}
    </Modal>
  );
}

interface ConnectErrors {
  subdomain?: string;
  apiKey?: string;
}

interface ConnectFormProps {
  source: SourceConfig;
  onSubmit: (credentials: ImportCredentials) => void;
  errorMessage: string | null;
}

function ConnectForm({ source, onSubmit, errorMessage }: ConnectFormProps) {
  const { t } = useTranslation("cloud");
  const [subdomain, setSubdomain] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [errors, setErrors] = useState<ConnectErrors>({});

  function findErrors(): ConnectErrors {
    const found: ConnectErrors = {};
    if (source.needsSubdomain && subdomain.trim() === "") {
      found.subdomain = t("import.modal.errors.subdomain", { name: source.name });
    }
    if (apiKey.trim() === "") {
      found.apiKey = t("import.modal.errors.apiKey", { name: source.name });
    }
    return found;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = findErrors();
    setErrors(found);
    if (hasErrors(found)) {
      focusFirstError(CONNECT_FIELD_IDS, found);
      return;
    }
    onSubmit({ subdomainOrUrl: source.needsSubdomain ? subdomain.trim() : undefined, apiKey: apiKey.trim() });
  }

  return (
    <form id={CONNECT_FORM_ID} noValidate onSubmit={submit} className="flex flex-col gap-4">
      {source.needsSubdomain ? (
        <TextInput
          id={SUBDOMAIN_FIELD_ID}
          label={t("import.modal.subdomain")}
          hint={t("import.modal.subdomainHint", { domain: source.domain })}
          placeholder={t("import.modal.subdomainPlaceholder")}
          value={subdomain}
          error={errors.subdomain}
          required
          autoComplete="off"
          onChange={(event) => setSubdomain(event.target.value)}
        />
      ) : null}
      <TextInput
        id={API_KEY_FIELD_ID}
        type="password"
        label={t("import.modal.apiKey", { name: source.name })}
        value={apiKey}
        error={errors.apiKey}
        required
        autoComplete="off"
        onChange={(event) => setApiKey(event.target.value)}
      />
      {errorMessage ? <InlineMessage tone="error">{errorMessage}</InlineMessage> : null}
    </form>
  );
}

// ---------- Import history and progress ----------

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

function JobRow({ job, onRetry }: { job: ImportJob; onRetry: (sourceId: ImportSource) => void }) {
  if (job.status === "running") {
    return <RunningJob job={job} />;
  }
  if (job.status === "failed") {
    return <FailedJob job={job} onRetry={onRetry} />;
  }
  return <CompletedJob job={job} />;
}

function JobHeading({ job, badge }: { job: ImportJob; badge: ReactNode }) {
  const { t } = useTranslation("cloud");
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-col">
        <p className="font-medium text-ink">{t("import.jobs.heading", { name: findSource(job.source).name })}</p>
        <p className="text-[13px] text-muted">{t("import.jobs.started", { when: relativeTime(job.startedAt, t) })}</p>
      </div>
      {badge}
    </div>
  );
}

function RunningJob({ job }: { job: ImportJob }) {
  const { t } = useTranslation("cloud");
  const percent = percentDone(job);

  return (
    <div className="flex flex-col gap-3">
      <JobHeading job={job} badge={<Badge tone="info">{t("import.jobs.statuses.running")}</Badge>} />
      <ProgressBar percent={percent} label={t("import.jobs.progressLabel", { name: findSource(job.source).name })} />
      <div className="flex flex-col gap-0.5 text-[13px]">
        <p className="text-ink">
          {t("import.jobs.ticketsOfTotal", { imported: formatNumber(job.ticketsImported), total: formatNumber(job.ticketsTotal), percent })}
        </p>
        <p className="text-muted">{othersLine(job, t)}</p>
      </div>
    </div>
  );
}

function CompletedJob({ job }: { job: ImportJob }) {
  const { t } = useTranslation("cloud");
  return (
    <div className="flex flex-col gap-1.5">
      <JobHeading job={job} badge={<Badge tone="success">{t("import.jobs.statuses.completed")}</Badge>} />
      <p className="text-[13px] text-text">{completedLine(job, t)}</p>
    </div>
  );
}

function FailedJob({ job, onRetry }: { job: ImportJob; onRetry: (sourceId: ImportSource) => void }) {
  const { t } = useTranslation("cloud");
  const errorText = job.error ?? t("import.jobs.failedFallback", { name: findSource(job.source).name });
  return (
    <div className="flex flex-col gap-2">
      <JobHeading job={job} badge={<Badge tone="danger">{t("import.jobs.statuses.failed")}</Badge>} />
      <InlineMessage tone="error">{errorText}</InlineMessage>
      <div>
        <Button size="small" onClick={() => onRetry(job.source)}>
          {t("import.jobs.retry")}
        </Button>
      </div>
    </div>
  );
}

function percentDone(job: ImportJob): number {
  if (job.ticketsTotal === 0) {
    return 0;
  }
  return Math.round((job.ticketsImported / job.ticketsTotal) * 100);
}

function othersLine(job: ImportJob, t: TFunction): string {
  const customers = t("cloud:import.counts.customers", { count: job.customersImported, value: formatNumber(job.customersImported) });
  const articles = t("cloud:import.counts.articles", { count: job.articlesImported, value: formatNumber(job.articlesImported) });
  return `${customers} · ${articles}`;
}

function completedLine(job: ImportJob, t: TFunction): string {
  const tickets = t("cloud:import.counts.tickets", { count: job.ticketsImported, value: formatNumber(job.ticketsImported) });
  return `${tickets} · ${othersLine(job, t)}`;
}

/** A bar for a long operation. It reports its value to screen readers. */
function ProgressBar({ percent, label }: { percent: number; label: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className="h-2 w-full overflow-hidden rounded-full bg-sunken"
    >
      <div className="h-full rounded-full bg-brand-500 transition-[width] duration-500" style={{ width: `${percent}%` }} />
    </div>
  );
}
