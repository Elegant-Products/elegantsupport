import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronUp, KeyRound, MoreHorizontal, Pencil, Send, Trash2 } from "lucide-react";
import type { WebhookDelivery, WebhookEndpoint } from "../../../shared/types";
import { useSendWebhookTestEvent, useSetWebhookEndpointEnabled } from "../../api/queries";
import { Badge } from "../../components/badges";
import { Button, IconButton } from "../../components/button";
import { Menu, MenuDivider, MenuItem } from "../../components/menu";
import { InlineMessage } from "../../components/states";
import { useToast } from "../../components/toast";
import { Switch } from "../../components/toggles";
import { relativeTime } from "../../lib/format";
import { errorMessage } from "../../lib/validation";
import { DeliveryResultBadge, eventLabel, resultLabel } from "./webhook-labels";
import { WebhookDeliveries } from "./webhook-deliveries";
import { EditWebhookModal } from "./webhook-add-modal";
import { RollSecretDialog } from "./webhook-roll-secret";

interface WebhookEndpointCardProps {
  endpoint: WebhookEndpoint;
  onTrash: (endpoint: WebhookEndpoint) => void;
}

/** One endpoint: its URL and events, the enabled switch, how the last delivery went, its actions and its delivery log. */
export function WebhookEndpointCard({ endpoint, onTrash }: WebhookEndpointCardProps) {
  const { t } = useTranslation("webhooks");
  const { showToast } = useToast();
  const setEnabled = useSetWebhookEndpointEnabled();
  const sendTest = useSendWebhookTestEvent();
  const [logOpen, setLogOpen] = useState(false);
  const [rollOpen, setRollOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  // The switch moves straight away and settles on the saved value once the save finishes.
  let shownEnabled = endpoint.enabled;
  if (setEnabled.isPending) {
    shownEnabled = setEnabled.variables.enabled;
  }

  function sendTestEvent() {
    sendTest.mutate(endpoint.id, {
      onSuccess: (delivery) => {
        setLogOpen(true);
        showToast(testResultMessage(delivery), delivery.succeeded ? "success" : "info");
      },
    });
  }

  function testResultMessage(delivery: WebhookDelivery): string {
    const result = resultLabel(delivery, t);
    if (delivery.succeeded) {
      return t("endpoint.testSucceeded", { code: result });
    }
    return t("endpoint.testFailed", { result });
  }

  const actionError = errorMessage(setEnabled.error ?? sendTest.error, t("common:states.saveFailed"));

  return (
    <article aria-label={endpoint.url} className="flex flex-col rounded-panel border border-line bg-surface">
      <div className="flex flex-col gap-3 px-5 py-4 max-sm:px-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <code className="font-mono text-[13px] font-medium wrap-anywhere text-ink">{endpoint.url}</code>
            <p className="text-[13px] text-muted">{t("endpoint.secret", { hint: endpoint.secretHint })}</p>
          </div>
          <Switch checked={shownEnabled} label={t("endpoint.enabled")} onChange={(enabled) => setEnabled.mutate({ endpointId: endpoint.id, enabled })} />
        </div>
        <EventBadges endpoint={endpoint} />
        <LastDelivery endpoint={endpoint} />
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3 max-sm:px-4">
        <Button
          size="small"
          variant="ghost"
          aria-expanded={logOpen}
          icon={logOpen ? <ChevronUp className="size-3.5" aria-hidden="true" /> : <ChevronDown className="size-3.5" aria-hidden="true" />}
          onClick={() => setLogOpen(!logOpen)}
        >
          {logOpen ? t("endpoint.hideDeliveries") : t("endpoint.showDeliveries")}
        </Button>
        <div className="ml-auto flex items-center gap-2">
          <Button
            size="small"
            variant="ghost"
            icon={<Pencil className="size-3.5" aria-hidden="true" />}
            aria-label={t("endpoint.editLabel", { url: endpoint.url })}
            onClick={() => setEditOpen(true)}
          >
            {t("endpoint.edit")}
          </Button>
          <Button size="small" icon={<Send className="size-3.5" aria-hidden="true" />} loading={sendTest.isPending} onClick={sendTestEvent}>
            {t("endpoint.sendTest")}
          </Button>
          <Menu
            align="end"
            width={200}
            trigger={(props) => (
              <IconButton {...props} size="small" label={t("endpoint.actions", { url: endpoint.url })}>
                <MoreHorizontal className="size-4" aria-hidden="true" />
              </IconButton>
            )}
          >
            <MenuItem icon={<KeyRound className="size-4" aria-hidden="true" />} onSelect={() => setRollOpen(true)}>
              {t("endpoint.rollSecret")}
            </MenuItem>
            <MenuDivider />
            <MenuItem danger icon={<Trash2 className="size-4" aria-hidden="true" />} onSelect={() => onTrash(endpoint)}>
              {t("endpoint.moveToTrash")}
            </MenuItem>
          </Menu>
        </div>
        {actionError ? (
          <div className="w-full">
            <InlineMessage tone="error">{actionError}</InlineMessage>
          </div>
        ) : null}
      </div>

      {logOpen ? (
        <div className="border-t border-line">
          <WebhookDeliveries endpoint={endpoint} />
        </div>
      ) : null}
      {rollOpen ? <RollSecretDialog endpoint={endpoint} onClose={() => setRollOpen(false)} /> : null}
      {editOpen ? <EditWebhookModal endpoint={endpoint} onClose={() => setEditOpen(false)} /> : null}
    </article>
  );
}

function EventBadges({ endpoint }: { endpoint: WebhookEndpoint }) {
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

function LastDelivery({ endpoint }: { endpoint: WebhookEndpoint }) {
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
        <span className="text-faint">{t("endpoint.noDeliveries")}</span>
      )}
    </p>
  );
}
