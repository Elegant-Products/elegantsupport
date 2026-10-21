import { useState } from "react";
import { useOpenOnNewParam } from "../../lib/use-open-on-new-param";
import { useTranslation } from "react-i18next";
import { KeyRound, Plus } from "lucide-react";
import type { ApiKey } from "../../../shared/types";
import { useApiKeys, useRevokeApiKey } from "../../api/queries";
import { Button } from "../../components/button";
import { Panel } from "../../components/layout";
import { ConfirmDialog } from "../../components/modal";
import { EmptyState, SectionError, SkeletonRows } from "../../components/states";
import { Table, TableBody, TableHeader, TableRow, Td, Th } from "../../components/table";
import { useToast } from "../../components/toast";
import { formatDate, relativeTime } from "../../lib/format";
import { errorMessage } from "../../lib/validation";
import { CreateApiKeyModal } from "./api-key-create-modal";

export function ApiKeysPanel() {
  const { t } = useTranslation("settings");
  const apiKeys = useApiKeys();
  const [createOpen, setCreateOpen] = useState(false);
  useOpenOnNewParam(() => setCreateOpen(true));
  const [keyToRevoke, setKeyToRevoke] = useState<ApiKey | null>(null);

  const createButton = (
    <Button variant="primary" icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => setCreateOpen(true)}>
      {t("api.keys.create")}
    </Button>
  );

  return (
    <Panel title={t("api.keys.title")} description={t("api.keys.description")} actions={createButton}>
      {apiKeys.isPending ? <SkeletonRows rows={2} /> : null}
      {apiKeys.isError ? <SectionError what={t("api.keys.what")} onRetry={() => void apiKeys.refetch()} retrying={apiKeys.isFetching} /> : null}
      {apiKeys.data?.length === 0 ? (
        <EmptyState
          icon={<KeyRound className="size-5" aria-hidden="true" />}
          title={t("api.keys.empty.title")}
          body={t("api.keys.empty.body")}
          action={
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              {t("api.keys.empty.action")}
            </Button>
          }
        />
      ) : null}
      {apiKeys.data && apiKeys.data.length > 0 ? <ApiKeysTable apiKeys={apiKeys.data} onRevoke={setKeyToRevoke} /> : null}
      {createOpen ? <CreateApiKeyModal onClose={() => setCreateOpen(false)} /> : null}
      {keyToRevoke ? <RevokeApiKeyDialog apiKey={keyToRevoke} onClose={() => setKeyToRevoke(null)} /> : null}
    </Panel>
  );
}

function ApiKeysTable({ apiKeys, onRevoke }: { apiKeys: ApiKey[]; onRevoke: (apiKey: ApiKey) => void }) {
  const { t } = useTranslation("settings");
  return (
    <Table caption={t("api.keys.title")}>
      <TableHeader>
        <Th>{t("api.keys.name")}</Th>
        <Th>{t("api.keys.key")}</Th>
        <Th>{t("api.keys.created")}</Th>
        <Th>{t("api.keys.lastUsed")}</Th>
        <Th>
          <span className="sr-only">{t("api.keys.actions")}</span>
        </Th>
      </TableHeader>
      <TableBody>
        {apiKeys.map((apiKey) => (
          <TableRow key={apiKey.id}>
            <Td>
              <span className="font-medium text-ink">{apiKey.name}</span>
            </Td>
            <Td>
              <code className="font-mono text-[13px] text-text">{apiKey.prefix}…</code>
            </Td>
            <Td>{formatDate(apiKey.createdAt)}</Td>
            <Td>{relativeTime(apiKey.lastUsedAt, t)}</Td>
            <Td>
              <div className="flex justify-end">
                <Button size="small" variant="danger" aria-label={t("api.keys.revokeLabel", { name: apiKey.name })} onClick={() => onRevoke(apiKey)}>
                  {t("api.keys.revoke")}
                </Button>
              </div>
            </Td>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function RevokeApiKeyDialog({ apiKey, onClose }: { apiKey: ApiKey; onClose: () => void }) {
  const { t } = useTranslation("settings");
  const { showToast } = useToast();
  const revokeApiKey = useRevokeApiKey();

  function confirm() {
    revokeApiKey.mutate(apiKey.id, {
      onSuccess: () => {
        showToast(t("api.keys.revoked"));
        onClose();
      },
    });
  }

  return (
    <ConfirmDialog
      open
      onClose={onClose}
      onConfirm={confirm}
      title={t("api.keys.revokeTitle", { name: apiKey.name })}
      body={t("api.keys.revokeBody")}
      confirmLabel={t("api.keys.revokeConfirm")}
      danger
      loading={revokeApiKey.isPending}
      error={revokeApiKey.isError ? errorMessage(revokeApiKey.error, t("common:states.saveFailed")) : null}
    />
  );
}
