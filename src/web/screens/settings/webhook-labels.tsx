import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import type { WebhookDeliveryResult, WebhookEndpoint, WebhookEvent } from "../../../shared/types";
import { WEBHOOK_EVENTS, WEBHOOK_TIMEOUT_SECONDS } from "../../../shared/webhooks";
import { Badge } from "../../components/badges";
import type { SelectOption } from "../../components/select";
import { relativeTime } from "../../lib/format";

/** Each event's name lives in webhooks.json under events.<key>. */
const eventLabelKeys: Record<WebhookEvent, string> = {
  "conversation.created": "webhooks:events.conversationCreated",
  "conversation.customer_replied": "webhooks:events.customerReplied",
  "conversation.agent_replied": "webhooks:events.agentReplied",
  "conversation.status_changed": "webhooks:events.statusChanged",
  "conversation.assigned": "webhooks:events.assigned",
  "conversation.tag_added": "webhooks:events.tagAdded",
  "conversation.rated": "webhooks:events.ratingReceived",
  "customer.created": "webhooks:events.customerCreated",
};

export function eventLabel(event: WebhookEvent, t: TFunction): string {
  return t(eventLabelKeys[event]);
}

/** Every event, for the events dropdown, with its technical name underneath. */
export function eventOptions(t: TFunction): SelectOption<WebhookEvent>[] {
  const options: SelectOption<WebhookEvent>[] = [];
  for (const event of WEBHOOK_EVENTS) {
    options.push({ value: event, label: eventLabel(event, t), description: event });
  }
  return options;
}

/** "200", "503", or "No response" when the endpoint didn't answer. */
export function resultLabel(result: WebhookDeliveryResult, t: TFunction): string {
  if (result.responseCode === null) {
    return t("webhooks:result.noResponse");
  }
  return String(result.responseCode);
}

/** The response code in green when the endpoint took the event, red when it didn't. */
export function DeliveryResultBadge({ result }: { result: WebhookDeliveryResult }) {
  const { t } = useTranslation("webhooks");
  const tone = result.succeeded ? "success" : "danger";
  const title = result.responseCode === null ? t("result.timedOut", { seconds: WEBHOOK_TIMEOUT_SECONDS }) : undefined;
  return (
    <span title={title}>
      <Badge tone={tone}>{resultLabel(result, t)}</Badge>
    </span>
  );
}

/** The events the endpoint is sent. */
export function EventBadges({ endpoint }: { endpoint: WebhookEndpoint }) {
  const { t } = useTranslation("webhooks");
  return (
    <ul aria-label={t("endpoint.eventCount", { count: endpoint.events.length })} className="flex flex-wrap gap-1.5">
      {endpoint.events.map((event) => (
        <li key={event}>
          <Badge>{eventLabel(event, t)}</Badge>
        </li>
      ))}
    </ul>
  );
}

/** How the endpoint's last delivery went, and when. */
export function LastDelivery({ endpoint }: { endpoint: WebhookEndpoint }) {
  const { t } = useTranslation("webhooks");
  const last = endpoint.lastDelivery;
  return (
    <p className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
      <span>{t("endpoint.lastDelivery")}</span>
      {last ? (
        <>
          <DeliveryResultBadge result={last} />
          <time dateTime={last.at}>{relativeTime(last.at, t)}</time>
        </>
      ) : (
        <span className="text-muted">{t("endpoint.noDeliveries")}</span>
      )}
    </p>
  );
}
