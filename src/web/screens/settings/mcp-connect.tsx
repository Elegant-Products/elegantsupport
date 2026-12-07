import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plug } from "lucide-react";
import type { McpConnection } from "../../../shared/types";
import { useMcpConnections, useMcpServerUrl, useRevokeMcpConnection } from "../../api/queries";
import { Button } from "../../components/button";
import { CopyField, Panel } from "../../components/layout";
import { ConfirmDialog } from "../../components/modal";
import { EmptyState, SectionError, SkeletonRows } from "../../components/states";
import { Table, TableBody, TableHeader, TableRow, Td, Th } from "../../components/table";
import { useToast } from "../../components/toast";
import { relativeTime } from "../../lib/format";
import { errorMessage } from "../../lib/validation";

const MCP_CLIENTS = ["Claude", "ChatGPT", "Codex"];

export function McpConnectPanel() {
  const { t, i18n } = useTranslation("settings");
  const serverUrl = useMcpServerUrl();
  // "Claude, ChatGPT or Codex": one instruction, since it is the same in every app.
  const clients = new Intl.ListFormat(i18n.language, { type: "disjunction" }).format(MCP_CLIENTS);

  return (
    <Panel title={t("api.mcp.title")} description={t("api.mcp.description")}>
      {serverUrl.isPending ? <SkeletonRows rows={1} /> : null}
      {serverUrl.isError ? <SectionError what={t("api.mcp.what")} onRetry={() => void serverUrl.refetch()} retrying={serverUrl.isFetching} /> : null}
      {serverUrl.data ? <CopyField label={t("api.mcp.url")} value={serverUrl.data} /> : null}
      <p className="text-text">{t("api.mcp.steps", { clients })}</p>
    </Panel>
  );
}

export function McpConnectionsPanel() {
  const { t } = useTranslation("settings");
  const connections = useMcpConnections();
  const [connectionToRevoke, setConnectionToRevoke] = useState<McpConnection | null>(null);

  return (
    <Panel title={t("api.connections.title")} description={t("api.connections.description")}>
      {connections.isPending ? <SkeletonRows rows={2} /> : null}
      {connections.isError ? (
        <SectionError what={t("api.connections.what")} onRetry={() => void connections.refetch()} retrying={connections.isFetching} />
      ) : null}
      {connections.data?.length === 0 ? (
        <EmptyState icon={<Plug className="size-5" aria-hidden="true" />} title={t("api.connections.empty.title")} body={t("api.connections.empty.body")} />
      ) : null}
      {connections.data && connections.data.length > 0 ? <ConnectionsTable connections={connections.data} onRevoke={setConnectionToRevoke} /> : null}
      {connectionToRevoke ? <RevokeConnectionDialog connection={connectionToRevoke} onClose={() => setConnectionToRevoke(null)} /> : null}
    </Panel>
  );
}

function ConnectionsTable({ connections, onRevoke }: { connections: McpConnection[]; onRevoke: (connection: McpConnection) => void }) {
  const { t } = useTranslation("settings");
  return (
    <Table caption={t("api.connections.title")}>
      <TableHeader>
        <Th>{t("api.connections.client")}</Th>
        <Th>{t("api.connections.connectedBy")}</Th>
        <Th>{t("api.connections.lastUsed")}</Th>
        <Th>
          <span className="sr-only">{t("api.connections.actions")}</span>
        </Th>
      </TableHeader>
      <TableBody>
        {connections.map((connection) => (
          <TableRow key={connection.id}>
            <Td>
              <span className="font-medium text-ink">{connection.clientName}</span>
            </Td>
            <Td>{connection.agentName}</Td>
            <Td>{relativeTime(connection.lastUsedAt, t)}</Td>
            <Td>
              <div className="flex justify-end">
                <Button
                  size="small"
                  variant="danger"
                  aria-label={t("api.connections.revokeLabel", { name: connection.clientName })}
                  onClick={() => onRevoke(connection)}
                >
                  {t("api.connections.revoke")}
                </Button>
              </div>
            </Td>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function RevokeConnectionDialog({ connection, onClose }: { connection: McpConnection; onClose: () => void }) {
  const { t } = useTranslation("settings");
  const { showToast } = useToast();
  const revokeConnection = useRevokeMcpConnection();

  function confirm() {
    revokeConnection.mutate(connection.id, {
      onSuccess: () => {
        showToast(t("api.connections.revoked", { name: connection.clientName }));
        onClose();
      },
    });
  }

  return (
    <ConfirmDialog
      open
      onClose={onClose}
      onConfirm={confirm}
      title={t("api.connections.revokeTitle", { name: connection.clientName })}
      body={t("api.connections.revokeBody", { name: connection.clientName })}
      confirmLabel={t("api.connections.revokeConfirm")}
      danger
      loading={revokeConnection.isPending}
      error={errorMessage(revokeConnection.error, t("common:states.saveFailed"))}
    />
  );
}
