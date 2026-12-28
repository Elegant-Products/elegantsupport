import { useTranslation } from "react-i18next";
import { Webhook } from "lucide-react";
import type { WebhookEndpoint } from "../../../shared/types";
import { DetailList } from "../../components/layout";
import type { TrashKindDisplay } from "../../extensions";
import { EventBadges, LastDelivery } from "./webhook-labels";

function EndpointUrl({ endpoint }: { endpoint: WebhookEndpoint }) {
  return <code className="block max-w-md truncate font-mono text-[13px] font-medium text-ink">{endpoint.url}</code>;
}

function EventCount({ endpoint }: { endpoint: WebhookEndpoint }) {
  const { t } = useTranslation("webhooks");
  return <>{t("endpoint.eventCount", { count: endpoint.events.length })}</>;
}

/** The endpoint as its card in Settings shows it, without the controls. */
function EndpointDetails({ endpoint }: { endpoint: WebhookEndpoint }) {
  const { t } = useTranslation("webhooks");
  const status = endpoint.enabled ? t("trash:details.on") : t("trash:details.off");
  return (
    <div className="flex flex-col gap-3">
      <EventBadges endpoint={endpoint} />
      <DetailList items={[{ label: t("trash:details.onceRestored"), value: status }]} />
      <p className="text-[13px] text-muted">{t("endpoint.secret", { hint: endpoint.secretHint })}</p>
      <LastDelivery endpoint={endpoint} />
    </div>
  );
}

/** Webhook endpoints on the Trash page, registered in core.tsx. */
export const webhookEndpointTrash: TrashKindDisplay<"webhookEndpoint"> = {
  kind: "webhookEndpoint",
  labelKey: "webhooks:trash.label",
  path: "webhooks",
  permission: "manageSettings",
  icon: Webhook,
  emptyTitleKey: "webhooks:trash.empty",
  columns: [
    { labelKey: "webhooks:trash.endpoint", render: (endpoint) => <EndpointUrl endpoint={endpoint} /> },
    { labelKey: "webhooks:trash.events", render: (endpoint) => <EventCount endpoint={endpoint} /> },
  ],
  nameOf: (endpoint) => endpoint.url,
  openPath: () => "/settings/webhooks",
  trashDetails: { noticeKey: "trash:notice.webhookEndpoint", render: (endpoint) => <EndpointDetails endpoint={endpoint} /> },
  order: 75,
};
