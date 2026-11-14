import { useState } from "react";
import { Navigate, useParams } from "react-router";
import { useTranslation } from "react-i18next";
import { RotateCcw } from "lucide-react";
import { TRASH_RETENTION_DAYS } from "../../shared/trash";
import type { InTrash, TrashKind, TrashRecords } from "../../shared/types";
import { useRestoreAllFromTrash, useTrash } from "../api/queries";
import { Button } from "../components/button";
import { EmptyCard, LoadingCard } from "../components/layout";
import { ConfirmDialog } from "../components/modal";
import { SectionPage } from "../components/section-layout";
import { SectionError } from "../components/states";
import { Table, TableBody, TableHeader, Th } from "../components/table";
import { useToast } from "../components/toast";
import { getTrashKinds, type TrashKindDisplay } from "../extensions";
import { PermissionGate } from "../lib/permissions";
import { errorMessage } from "../lib/validation";
import { TrashRow } from "./trash-row";
import { useTrashSummary } from "./use-trash-summary";

/** /trash/:kindPath: one kind's records in Trash. An address for a kind this edition doesn't have goes to the first tab. */
export function TrashKindPage() {
  const params = useParams();
  const display = getTrashKinds().find((candidate) => candidate.path === params.kindPath);
  if (!display) {
    return <Navigate to="/trash" replace />;
  }
  return (
    <PermissionGate permission={display.permission} otherwise="/trash">
      <TrashKindSection key={display.kind} display={display} />
    </PermissionGate>
  );
}

function TrashKindSection({ display }: { display: TrashKindDisplay }) {
  const { t } = useTranslation("trash");
  const summary = useTrashSummary();
  const trash = useTrash(display.kind);
  const [confirmingRestoreAll, setConfirmingRestoreAll] = useState(false);
  const label = t(display.labelKey);
  const count = trash.data?.length ?? 0;

  function renderBody() {
    if (trash.isError) {
      return <SectionError what={label} onRetry={() => void trash.refetch()} retrying={trash.isFetching} />;
    }
    if (!trash.data) {
      return <LoadingCard rows={4} />;
    }
    if (trash.data.length === 0) {
      const Icon = display.icon;
      return (
        <EmptyCard
          icon={<Icon className="size-5" aria-hidden="true" />}
          title={t(display.emptyTitleKey)}
          body={t("emptyTab", { count: TRASH_RETENTION_DAYS })}
        />
      );
    }
    return <TrashTable display={display} records={trash.data} />;
  }

  const restoreAllButton =
    count > 0 ? (
      <Button icon={<RotateCcw className="size-4" aria-hidden="true" />} onClick={() => setConfirmingRestoreAll(true)}>
        {t("actions.restoreAll")}
      </Button>
    ) : null;

  return (
    <SectionPage title={label} description={summary} actions={restoreAllButton}>
      {renderBody()}
      {confirmingRestoreAll ? <RestoreAllDialog kind={display.kind} count={count} onClose={() => setConfirmingRestoreAll(false)} /> : null}
    </SectionPage>
  );
}

/** Narrower than the default: with "Trashed on" hidden, Trash fits a 1024px window with the sidebar open. */
const TRASH_TABLE_MIN_WIDTH = 480;

function TrashTable({ display, records }: { display: TrashKindDisplay; records: Array<InTrash<TrashRecords[TrashKind]>> }) {
  const { t } = useTranslation("trash");
  return (
    <Table caption={t("tableLabel", { label: t(display.labelKey) })} minWidth={TRASH_TABLE_MIN_WIDTH}>
      <TableHeader>
        {display.columns.map((column) => (
          <Th key={column.labelKey}>{t(column.labelKey)}</Th>
        ))}
        <Th hideWhenNarrow>{t("columns.trashedOn")}</Th>
        <Th>{t("columns.deletedIn")}</Th>
        <Th>
          <span className="sr-only">{t("columns.actions")}</span>
        </Th>
      </TableHeader>
      <TableBody>
        {records.map((record) => (
          <TrashRow key={record.id} display={display} record={record} />
        ))}
      </TableBody>
    </Table>
  );
}

function RestoreAllDialog({ kind, count, onClose }: { kind: TrashKind; count: number; onClose: () => void }) {
  const { t } = useTranslation("trash");
  const { showToast } = useToast();
  const restoreAll = useRestoreAllFromTrash();

  async function confirm() {
    try {
      await restoreAll.mutateAsync(kind);
    } catch {
      // Shown inside the dialog, read from restoreAll.error.
      return;
    }
    onClose();
    showToast(t("toast.restoredAll", { count }));
  }

  return (
    <ConfirmDialog
      open
      onClose={onClose}
      onConfirm={() => void confirm()}
      title={t("restoreAll.title", { count })}
      body={t("restoreAll.body")}
      confirmLabel={t("actions.restoreAll")}
      loading={restoreAll.isPending}
      error={errorMessage(restoreAll.error, t("common:states.saveFailed"))}
    />
  );
}
