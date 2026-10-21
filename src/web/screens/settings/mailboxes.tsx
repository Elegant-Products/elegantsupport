import { useId, useState } from "react";
import { useOpenOnNewParam } from "../../lib/use-open-on-new-param";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronRight, Mail, Plus } from "lucide-react";
import type { Mailbox } from "../../../shared/types";
import { useMailboxes } from "../../api/queries";
import { Badge } from "../../components/badges";
import { Button } from "../../components/button";
import { Card, CopyField, DetailList, EmptyCard, LoadingCard, Panel } from "../../components/layout";
import { SectionError } from "../../components/states";
import { AddMailboxModal } from "./mailbox-add-modal";
import { SectionPage } from "../../components/section-layout";

type BadgeTone = "success" | "warn" | "neutral";

const OUTBOUND_TONES: Record<Mailbox["outboundStatus"], BadgeTone> = {
  verified: "success",
  pending: "warn",
  not_configured: "neutral",
};

export function MailboxSettings() {
  const { t } = useTranslation("settings");
  const mailboxes = useMailboxes();
  const [addOpen, setAddOpen] = useState(false);
  useOpenOnNewParam(() => setAddOpen(true));

  const addButton = (
    <Button variant="primary" icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => setAddOpen(true)}>
      {t("mailboxes.add")}
    </Button>
  );

  return (
    <SectionPage title={t("nav.mailboxes")} description={t("mailboxes.description")} actions={addButton}>
      <ForwardingSteps />
      {mailboxes.isPending ? <LoadingCard rows={3} /> : null}
      {mailboxes.isError ? <SectionError what={t("mailboxes.what")} onRetry={() => void mailboxes.refetch()} retrying={mailboxes.isFetching} /> : null}
      {mailboxes.data?.length === 0 ? (
        <EmptyCard
          icon={<Mail className="size-5" aria-hidden="true" />}
          title={t("mailboxes.empty.title")}
          body={t("mailboxes.empty.body")}
          action={
            <Button variant="primary" onClick={() => setAddOpen(true)}>
              {t("mailboxes.empty.action")}
            </Button>
          }
        />
      ) : null}
      {mailboxes.data?.map((mailbox) => (
        <MailboxPanel key={mailbox.id} mailbox={mailbox} />
      ))}
      {addOpen ? <AddMailboxModal onClose={() => setAddOpen(false)} /> : null}
    </SectionPage>
  );
}

/** Three short steps, closed until someone wants them. */
function ForwardingSteps() {
  const { t } = useTranslation("settings");
  const [open, setOpen] = useState(false);
  const stepsId = useId();
  const steps = [t("mailboxes.howTo.step1"), t("mailboxes.howTo.step2"), t("mailboxes.howTo.step3")];
  const icon = open ? <ChevronDown className="size-4" aria-hidden="true" /> : <ChevronRight className="size-4" aria-hidden="true" />;

  return (
    <Card>
      <div className="p-2">
        <Button variant="ghost" size="small" icon={icon} aria-expanded={open} aria-controls={open ? stepsId : undefined} onClick={() => setOpen(!open)}>
          {t("mailboxes.howTo.title")}
        </Button>
      </div>
      {open ? (
        <ol id={stepsId} className="list-decimal space-y-2 border-t border-line py-4 pr-5 pl-10 text-text">
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      ) : null}
    </Card>
  );
}

function MailboxPanel({ mailbox }: { mailbox: Mailbox }) {
  const { t } = useTranslation("settings");
  const forwardingBadge = mailbox.forwardingVerified ? (
    <Badge tone="success">{t("mailboxes.forwardingStatus.verified")}</Badge>
  ) : (
    <Badge tone="warn">{t("mailboxes.forwardingStatus.waiting")}</Badge>
  );
  const outboundBadge = <Badge tone={OUTBOUND_TONES[mailbox.outboundStatus]}>{t(`mailboxes.outbound.${mailbox.outboundStatus}`)}</Badge>;

  return (
    <Panel title={mailbox.name} description={mailbox.supportAddress}>
      <CopyField label={t("mailboxes.forwardingAddress")} value={mailbox.forwardingAddress} />
      <DetailList
        items={[
          { label: t("mailboxes.forwarding"), value: forwardingBadge },
          { label: t("mailboxes.sending"), value: outboundBadge },
        ]}
      />
    </Panel>
  );
}
