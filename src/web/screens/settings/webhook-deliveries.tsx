import { useTranslation } from "react-i18next";
import { Send } from "lucide-react";
import type { WebhookEndpoint } from "../../../shared/types";
import { useWebhookDeliveries } from "../../api/queries";
import { EmptyState, SectionError, SkeletonRows } from "../../components/states";
import { WebhookDeliveryRow } from "./webhook-delivery-row";

/** One endpoint's delivery log, newest first. It loads when it is opened, and loads and fails on its own. */
export function WebhookDeliveries({ endpoint }: { endpoint: WebhookEndpoint }) {
  const { t } = useTranslation("webhooks");
  const deliveries = useWebhookDeliveries(endpoint.id);

  if (deliveries.isPending) {
    return <SkeletonRows rows={3} />;
  }
  if (deliveries.isError) {
    return (
      <div className="p-4">
        <SectionError what={t("deliveries.what")} onRetry={() => void deliveries.refetch()} retrying={deliveries.isFetching} />
      </div>
    );
  }
  if (deliveries.data.length === 0) {
    return <EmptyState icon={<Send className="size-5" aria-hidden="true" />} title={t("deliveries.emptyTitle")} body={t("deliveries.emptyBody")} />;
  }

  return (
    <ul aria-label={t("deliveries.what")} className="divide-y divide-line">
      {deliveries.data.map((delivery) => (
        <WebhookDeliveryRow key={delivery.id} delivery={delivery} />
      ))}
    </ul>
  );
}
