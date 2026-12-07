import { type ReactNode, useId, useState } from "react";
import type { TFunction } from "i18next";
import { useOpenOnNewParam } from "../../lib/use-open-on-new-param";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronRight, Mail, Plus, Send } from "lucide-react";
import type { Mailbox } from "../../../shared/types";
import { useMailboxes } from "../../api/queries";
import { Badge, type BadgeTone } from "../../components/badges";
import { Button } from "../../components/button";
import { Segmented } from "../../components/toggles";
import { Card, CopyField, DetailList, EmptyCard, LoadingCard, Panel } from "../../components/layout";
import { InlineMessage, SectionError, Skeleton } from "../../components/states";
import { useToast } from "../../components/toast";
import { errorMessage } from "../../lib/validation";
import { useInboundEmailSetup, useResendMailboxConfirmation } from "../../api/email-queries";
import { SenderDomainSection } from "./mailbox-sender-domain";
import { AddMailboxModal } from "./mailbox-add-modal";
import { SectionPage } from "../../components/section-layout";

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
      <InboundDomainSteps />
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

/** Set-up steps in a card, closed until someone wants them. A picker, if given, sits above the steps. */
function SetupSteps({ title, steps, picker }: { title: string; steps: string[]; picker?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const stepsId = useId();
  const icon = open ? <ChevronDown className="size-4" aria-hidden="true" /> : <ChevronRight className="size-4" aria-hidden="true" />;

  return (
    <Card>
      <div className="p-2">
        <Button variant="ghost" size="small" icon={icon} aria-expanded={open} aria-controls={open ? stepsId : undefined} onClick={() => setOpen(!open)}>
          {title}
        </Button>
      </div>
      {open ? (
        <div id={stepsId} className="flex flex-col gap-4 border-t border-line py-4 pr-5 pl-5">
          {picker}
          <ol className="list-decimal space-y-2 pl-5 text-text">
            {steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
      ) : null}
    </Card>
  );
}

type EmailProvider = "gmail" | "microsoft" | "other";

/** The forwarding steps for one provider: copy the address, the provider's own steps, then the test email. */
function forwardingSteps(provider: EmailProvider, t: TFunction): string[] {
  const providerSteps: Record<EmailProvider, string[]> = {
    gmail: [t("mailboxes.howTo.gmail.addAddress"), t("mailboxes.howTo.gmail.confirm"), t("mailboxes.howTo.gmail.turnOn"), t("mailboxes.howTo.gmail.admin")],
    microsoft: [t("mailboxes.howTo.microsoft.turnOn"), t("mailboxes.howTo.microsoft.admin")],
    other: [t("mailboxes.howTo.other.turnOn")],
  };
  return [t("mailboxes.howTo.copyAddress"), ...providerSteps[provider], t("mailboxes.howTo.testEmail")];
}

function ForwardingSteps() {
  const { t } = useTranslation("settings");
  const [provider, setProvider] = useState<EmailProvider>("gmail");
  const picker = (
    <Segmented<EmailProvider>
      label={t("mailboxes.howTo.provider")}
      value={provider}
      onChange={setProvider}
      options={[
        { value: "gmail", label: t("mailboxes.howTo.providers.gmail") },
        { value: "microsoft", label: t("mailboxes.howTo.providers.microsoft") },
        { value: "other", label: t("mailboxes.howTo.providers.other") },
      ]}
    />
  );
  return <SetupSteps title={t("mailboxes.howTo.title")} steps={forwardingSteps(provider, t)} picker={picker} />;
}

/**
 * A self-hosted install receives on its own domain: its owner points that domain's
 * Email Routing at the Worker once. A host that manages the domain needs no steps.
 */
function InboundDomainSteps() {
  const { t } = useTranslation("email");
  const setup = useInboundEmailSetup();

  if (setup.isPending) {
    return <Skeleton className="h-[50px] w-full" />;
  }
  if (setup.isError) {
    return <SectionError what={t("inbound.what")} onRetry={() => void setup.refetch()} retrying={setup.isFetching} />;
  }
  if (setup.data.managed) {
    return null;
  }
  const domain = setup.data.domain;
  const steps = [t("inbound.step1", { domain }), t("inbound.step2", { domain }), t("inbound.step3")];
  return <SetupSteps title={t("inbound.title", { domain })} steps={steps} />;
}

function MailboxPanel({ mailbox }: { mailbox: Mailbox }) {
  const { t } = useTranslation("settings");
  const forwardingBadge = mailbox.forwardingVerified ? (
    <Badge tone="success">{t("mailboxes.forwardingStatus.verified")}</Badge>
  ) : (
    <Badge tone="warn">{t("mailboxes.forwardingStatus.waiting")}</Badge>
  );
  const outboundBadge = <Badge tone={OUTBOUND_TONES[mailbox.outboundStatus]}>{t(`mailboxes.outbound.${mailbox.outboundStatus}`)}</Badge>;

  const confirmationBadge = mailbox.supportAddressConfirmed ? (
    <Badge tone="success">{t("mailboxes.confirmation.confirmed")}</Badge>
  ) : (
    <Badge tone="warn">{t("mailboxes.confirmation.waiting")}</Badge>
  );

  return (
    <Panel title={mailbox.name} description={mailbox.supportAddress}>
      <CopyField label={t("mailboxes.forwardingAddress")} value={mailbox.forwardingAddress} />
      <DetailList
        items={[
          { label: t("mailboxes.supportAddress"), value: confirmationBadge },
          { label: t("mailboxes.forwarding"), value: forwardingBadge },
          { label: t("mailboxes.sending"), value: outboundBadge },
        ]}
      />
      {mailbox.supportAddressConfirmed ? null : <ConfirmationWaiting mailbox={mailbox} />}
      <SenderDomainSection mailboxId={mailbox.id} />
    </Panel>
  );
}

/** Until someone opens the link emailed to the support address, replies don't go out from it. */
function ConfirmationWaiting({ mailbox }: { mailbox: Mailbox }) {
  const { t } = useTranslation("settings");
  const { showToast } = useToast();
  const resend = useResendMailboxConfirmation(mailbox.id);
  const resendError = errorMessage(resend.error, t("mailboxes.confirmation.resendFailed"));

  function sendAgain() {
    resend.mutate(undefined, {
      onSuccess: () => showToast(t("mailboxes.confirmation.sent", { address: mailbox.supportAddress })),
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[13px] text-muted">{t("mailboxes.confirmation.hint", { address: mailbox.supportAddress })}</p>
      <div>
        <Button size="small" icon={<Send className="size-4" aria-hidden="true" />} loading={resend.isPending} onClick={sendAgain}>
          {t("mailboxes.confirmation.resend")}
        </Button>
      </div>
      {resendError ? <InlineMessage tone="error">{resendError}</InlineMessage> : null}
    </div>
  );
}
