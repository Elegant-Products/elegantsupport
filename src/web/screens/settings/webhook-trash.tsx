import { useTranslation } from "react-i18next";
import { Webhook } from "lucide-react";
import type { WebhookEndpoint } from "../../../shared/types";
import type { TrashKindDisplay } from "../../extensions";

function EndpointUrl({ endpoint }: { endpoint: WebhookEndpoint }) {
  return <code className="block max-w-md truncate font-mono text-[13px] font-medium text-ink">{endpoint.url}</code>;
}

function EventCount({ endpoint }: { endpoint: WebhookEndpoint }) {
  const { t } = useTranslation("webhooks");
  return <>{t("endpoint.eventCount", { count: endpoint.events.length })}</>;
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
  order: 75,
};
