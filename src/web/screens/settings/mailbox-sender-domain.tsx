import { useTranslation } from "react-i18next";
import { RefreshCw } from "lucide-react";
import { outboundStatusOf } from "../../../shared/sender-domain";
import type { SenderDnsRecord, SenderDomain } from "../../../shared/types";
import { useSenderDomain, useVerifySenderDomain } from "../../api/email-queries";
import { Badge } from "../../components/badges";
import { Button } from "../../components/button";
import { CopyField } from "../../components/layout";
import { InlineMessage, SectionError, Skeleton } from "../../components/states";
import { useToast } from "../../components/toast";
import { errorMessage } from "../../lib/validation";

/**
 * The DNS records a mailbox's support domain needs before replies can go out from
 * it (DKIM and Return-Path), from the email provider, with a button to check them
 * again. Shows nothing on an install that doesn't manage sending domains.
 */

export function SenderDomainSection({ mailboxId }: { mailboxId: string }) {
  const { t } = useTranslation("email");
  const senderDomain = useSenderDomain(mailboxId);

  if (senderDomain.isPending) {
    return <Skeleton className="h-40 w-full" />;
  }
  if (senderDomain.isError) {
    return <SectionError what={t("senderDomain.what")} onRetry={() => void senderDomain.refetch()} retrying={senderDomain.isFetching} />;
  }
  if (senderDomain.data === null) {
    return null;
  }
  return <SenderDomainRecords mailboxId={mailboxId} domain={senderDomain.data} />;
}

function SenderDomainRecords({ mailboxId, domain }: { mailboxId: string; domain: SenderDomain }) {
  const { t } = useTranslation("email");
  const { showToast } = useToast();
  const verify = useVerifySenderDomain(mailboxId);
  const verifyError = errorMessage(verify.error, t("senderDomain.checkFailed"));

  function check() {
    verify.mutate(undefined, {
      onSuccess: (checked) => {
        if (outboundStatusOf(checked) === "verified") {
          showToast(t("senderDomain.allFound", { domain: checked.domain }));
        }
      },
    });
  }

  const allFound = outboundStatusOf(domain) === "verified";

  return (
    <div className="flex flex-col gap-3 border-t border-line pt-4">
      <div className="flex flex-col gap-0.5">
        <h3 className="text-[14px] font-semibold text-ink">{t("senderDomain.title")}</h3>
        <p className="text-[13px] text-muted">{t("senderDomain.description", { domain: domain.domain })}</p>
      </div>
      <ul className="flex flex-col gap-3">
        {domain.records.map((record) => (
          <li key={record.purpose}>
            <DnsRecord record={record} />
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <Button size="small" icon={<RefreshCw className="size-4" aria-hidden="true" />} loading={verify.isPending} onClick={check}>
          {t("senderDomain.check")}
        </Button>
        {allFound ? null : <span className="text-[13px] text-muted">{t("senderDomain.dnsDelay")}</span>}
      </div>
      {verifyError ? <InlineMessage tone="error">{verifyError}</InlineMessage> : null}
    </div>
  );
}

function DnsRecord({ record }: { record: SenderDnsRecord }) {
  const { t } = useTranslation("email");
  const badge = record.verified ? <Badge tone="success">{t("senderDomain.found")}</Badge> : <Badge tone="warn">{t("senderDomain.notFound")}</Badge>;

  return (
    <div className="flex flex-col gap-3 rounded-control border border-line p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] font-medium text-ink">{t(`senderDomain.purpose.${record.purpose}`)}</span>
        <Badge>{record.type}</Badge>
        {badge}
      </div>
      <CopyField label={t("senderDomain.host")} value={record.host} />
      <CopyField label={t("senderDomain.value")} value={record.value} />
    </div>
  );
}
