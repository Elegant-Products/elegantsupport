import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SectionPage } from "../components/section-layout";
import { Plug } from "lucide-react";
import type { Integration } from "../../shared/types";
import { Badge } from "../components/badges";
import { Button } from "../components/button";
import { Panel } from "../components/layout";
import { ConfirmDialog } from "../components/modal";
import { EmptyState, InlineMessage, SectionError, SkeletonRows } from "../components/states";
import { useToast } from "../components/toast";
import { errorMessage } from "../lib/validation";
import { useConnectIntegration, useDisconnectIntegration, useIntegrations } from "./queries";

/** Settings > Integrations: connect the tools your team already uses. */
export function IntegrationsSettings() {
  const { t } = useTranslation("cloud");
  const integrations = useIntegrations();

  return (
    <SectionPage title={t("integrations.title")} description={t("integrations.description")}>
      <Panel title={t("integrations.listTitle")}>
        {integrations.isPending ? <SkeletonRows rows={4} /> : null}
        {integrations.isError ? (
          <SectionError what={t("integrations.title")} onRetry={() => void integrations.refetch()} retrying={integrations.isFetching} />
        ) : null}
        {integrations.data && integrations.data.length === 0 ? (
          <EmptyState icon={<Plug className="size-5" />} title={t("integrations.emptyTitle")} body={t("integrations.emptyBody")} />
        ) : null}
        {integrations.data && integrations.data.length > 0 ? (
          <ul className="flex flex-col divide-y divide-line">
            {integrations.data.map((integration) => (
              <li key={integration.id} className="py-4 first:pt-0 last:pb-0">
                <IntegrationRow integration={integration} />
              </li>
            ))}
          </ul>
        ) : null}
      </Panel>
    </SectionPage>
  );
}

function IntegrationRow({ integration }: { integration: Integration }) {
  const { t } = useTranslation("cloud");
  const { showToast } = useToast();
  const connect = useConnectIntegration();
  const disconnect = useDisconnectIntegration();
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);

  function connectNow() {
    connect.mutate(integration.id, {
      onSuccess: () => showToast(t("integrations.connected", { name: integration.name })),
    });
  }

  function disconnectNow() {
    disconnect.mutate(integration.id, {
      onSuccess: () => {
        setConfirmingDisconnect(false);
        showToast(t("integrations.disconnected", { name: integration.name }));
      },
    });
  }

  function closeConfirm() {
    disconnect.reset();
    setConfirmingDisconnect(false);
  }

  const connectError = errorMessage(connect.error, t("common:states.saveFailed"));
  const disconnectError = errorMessage(disconnect.error, t("common:states.saveFailed"));

  return (
    <div className="flex flex-col gap-2">
      {/* The text keeps at least 14rem; when the row is tighter, the button wraps under it. */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-[1_1_14rem] flex-col gap-0.5">
          <div className="flex items-center gap-2">
            <p className="font-medium text-ink">{integration.name}</p>
            {integration.connected ? <Badge tone="success">{t("integrations.connectedBadge")}</Badge> : null}
          </div>
          <p className="text-[13px] text-muted">{integration.description}</p>
          {integration.connectedAccount ? (
            <p className="text-[13px] text-text">{t("integrations.account", { account: integration.connectedAccount })}</p>
          ) : null}
        </div>
        {integration.connected ? (
          <Button variant="danger" aria-label={t("integrations.disconnectNamed", { name: integration.name })} onClick={() => setConfirmingDisconnect(true)}>
            {t("integrations.disconnect")}
          </Button>
        ) : (
          <Button aria-label={t("integrations.connectNamed", { name: integration.name })} loading={connect.isPending} onClick={connectNow}>
            {t("integrations.connect")}
          </Button>
        )}
      </div>
      {connectError ? <InlineMessage tone="error">{connectError}</InlineMessage> : null}
      <ConfirmDialog
        open={confirmingDisconnect}
        onClose={closeConfirm}
        onConfirm={disconnectNow}
        title={t("integrations.confirmTitle", { name: integration.name })}
        body={t("integrations.confirmBody", { name: integration.name })}
        confirmLabel={t("integrations.disconnect")}
        danger
        loading={disconnect.isPending}
        error={disconnectError}
      />
    </div>
  );
}
