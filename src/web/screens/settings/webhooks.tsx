import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus, Webhook } from "lucide-react";
import type { WebhookEndpoint } from "../../../shared/types";
import { useWebhookEndpoints } from "../../api/queries";
import { Button } from "../../components/button";
import { EmptyCard, LoadingCard } from "../../components/layout";
import { SectionPage } from "../../components/section-layout";
import { InlineMessage, SectionError } from "../../components/states";
import { useOpenOnNewParam } from "../../lib/use-open-on-new-param";
import { useTrashActions } from "../../trash/use-trash-actions";
import { AddWebhookModal } from "./webhook-add-modal";
import { WebhookEndpointCard } from "./webhook-endpoint-card";

/** Settings → Webhooks: the endpoints that receive the workspace's events, each with its own delivery log. */
export function WebhookSettings() {
  const { t } = useTranslation("webhooks");
  const endpoints = useWebhookEndpoints();
  const [addOpen, setAddOpen] = useState(false);
  useOpenOnNewParam(() => setAddOpen(true));
  const trash = useTrashActions();

  function moveToTrash(endpoint: WebhookEndpoint) {
    void trash.moveToTrash({ kind: "webhookEndpoint", id: endpoint.id, name: endpoint.url });
  }

  const addButton = (
    <Button variant="primary" icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => setAddOpen(true)}>
      {t("add")}
    </Button>
  );

  return (
    <SectionPage title={t("nav")} description={t("description")} actions={addButton}>
      {endpoints.isPending ? <LoadingCard rows={3} /> : null}
      {endpoints.isError ? <SectionError what={t("what")} onRetry={() => void endpoints.refetch()} retrying={endpoints.isFetching} /> : null}
      {endpoints.data?.length === 0 ? (
        <EmptyCard
          icon={<Webhook className="size-5" aria-hidden="true" />}
          title={t("empty.title")}
          body={t("empty.body")}
          action={
            <Button variant="primary" onClick={() => setAddOpen(true)}>
              {t("empty.action")}
            </Button>
          }
        />
      ) : null}
      {trash.error ? <InlineMessage tone="error">{trash.error}</InlineMessage> : null}
      {endpoints.data?.map((endpoint) => (
        <WebhookEndpointCard key={endpoint.id} endpoint={endpoint} onTrash={moveToTrash} />
      ))}
      {addOpen ? <AddWebhookModal onClose={() => setAddOpen(false)} /> : null}
    </SectionPage>
  );
}
