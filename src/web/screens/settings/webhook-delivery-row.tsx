import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { RotateCw } from "lucide-react";
import type { WebhookDelivery } from "../../../shared/types";
import { useResendWebhookDelivery } from "../../api/queries";
import { Badge } from "../../components/badges";
import { Button } from "../../components/button";
import { CodeBlock } from "../../components/code-block";
import { DisclosureRow } from "../../components/disclosure-row";
import { InlineMessage } from "../../components/states";
import { useToast } from "../../components/toast";
import { formatDateTime } from "../../lib/format";
import { errorMessage } from "../../lib/validation";
import { DeliveryResultBadge, eventLabel, resultLabel } from "./webhook-labels";

const ONE_SECOND_MS = 1000;

/** "240 ms" under a second, "1.2 s" from then on. */
function formatDuration(durationMs: number, t: TFunction): string {
  if (durationMs < ONE_SECOND_MS) {
    return t("webhooks:deliveries.durationMs", { count: durationMs });
  }
  const seconds = (durationMs / ONE_SECOND_MS).toFixed(1);
  return t("webhooks:deliveries.durationSeconds", { seconds });
}

/** A small badge for deliveries no real event caused. */
function TriggerBadge({ delivery }: { delivery: WebhookDelivery }) {
  const { t } = useTranslation("webhooks");
  if (delivery.trigger === "test") {
    return <Badge tone="info">{t("deliveries.test")}</Badge>;
  }
  if (delivery.trigger === "resend") {
    return <Badge>{t("deliveries.resend")}</Badge>;
  }
  return null;
}

/** One delivery: when, which event, the response code and how long it took. Opens to show the request and response, with Resend. */
export function WebhookDeliveryRow({ delivery }: { delivery: WebhookDelivery }) {
  const { t } = useTranslation("webhooks");

  const summary = (
    <div className="@container flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
      <DeliveryResultBadge result={delivery} />
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <span className="truncate font-medium text-ink">{eventLabel(delivery.event, t)}</span>
        <TriggerBadge delivery={delivery} />
      </span>
      <span className="text-muted tabular-nums">{formatDuration(delivery.durationMs, t)}</span>
      <time dateTime={delivery.at} className="text-muted tabular-nums">
        {formatDateTime(delivery.at)}
      </time>
    </div>
  );

  return (
    <li>
      <DisclosureRow summary={summary}>
        <CodeBlock label={t("deliveries.request")} code={delivery.requestBody} />
        <CodeBlock label={t("deliveries.responseBody")} code={delivery.responseBody} emptyText={t("deliveries.emptyResponse")} />
        <ResendButton delivery={delivery} />
      </DisclosureRow>
    </li>
  );
}

function ResendButton({ delivery }: { delivery: WebhookDelivery }) {
  const { t } = useTranslation("webhooks");
  const { showToast } = useToast();
  const resend = useResendWebhookDelivery();

  function resendNow() {
    resend.mutate(delivery.id, {
      onSuccess: (newDelivery) => showToast(t("deliveries.resent", { result: resultLabel(newDelivery, t) })),
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button size="small" icon={<RotateCw className="size-3.5" aria-hidden="true" />} loading={resend.isPending} onClick={resendNow}>
        {t("deliveries.resendAction")}
      </Button>
      {resend.isError ? <InlineMessage tone="error">{errorMessage(resend.error, t("common:states.saveFailed"))}</InlineMessage> : null}
    </div>
  );
}
