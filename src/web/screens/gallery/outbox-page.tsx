import { useTranslation } from "react-i18next";
import { Inbox, Paperclip } from "lucide-react";
import type { OutboxEmail } from "../../../shared/types";
import { useOutbox } from "../../api/email-queries";
import { Button } from "../../components/button";
import { CodeBlock } from "../../components/code-block";
import { DisclosureRow } from "../../components/disclosure-row";
import { DetailList, EmptyCard, LoadingCard, PageFrame, PageHeader, RowList } from "../../components/layout";
import { SectionError } from "../../components/states";
import { formatBytes, formatDateTime } from "../../lib/format";

/**
 * Development only: the email the Worker kept instead of sending, because no
 * Postmark token is set. Replies, password resets and invites all land here, so
 * they can be read and their links followed without a real mailbox.
 */
export function OutboxPage() {
  const { t } = useTranslation("email");
  const outbox = useOutbox();

  const refresh = (
    <Button onClick={() => void outbox.refetch()} loading={outbox.isFetching && !outbox.isPending}>
      {t("outbox.refresh")}
    </Button>
  );

  return (
    <PageFrame>
      <PageHeader title={t("outbox.title")} description={t("outbox.description")} actions={refresh} />
      {outbox.isPending ? <LoadingCard rows={4} /> : null}
      {outbox.isError ? <SectionError what={t("outbox.title")} onRetry={() => void outbox.refetch()} retrying={outbox.isFetching} /> : null}
      {outbox.data?.length === 0 ? (
        <EmptyCard icon={<Inbox className="size-5" aria-hidden="true" />} title={t("outbox.empty.title")} body={t("outbox.empty.body")} />
      ) : null}
      {outbox.data && outbox.data.length > 0 ? (
        <RowList>
          {outbox.data.map((email) => (
            <OutboxRow key={email.id} email={email} />
          ))}
        </RowList>
      ) : null}
    </PageFrame>
  );
}

function headerLines(headers: Record<string, string>): string {
  const lines: string[] = [];
  for (const [name, value] of Object.entries(headers)) {
    lines.push(`${name}: ${value}`);
  }
  return lines.join("\n");
}

function OutboxRow({ email }: { email: OutboxEmail }) {
  const { t } = useTranslation("email");

  const summary = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
      <span className="min-w-0 flex-[1_1_12rem] truncate font-medium text-ink">{email.subject}</span>
      <span className="min-w-0 truncate text-muted">{email.to}</span>
      <time dateTime={email.createdAt} className="text-muted tabular-nums">
        {formatDateTime(email.createdAt)}
      </time>
    </div>
  );

  const details = [
    { label: t("outbox.from"), value: email.from },
    { label: t("outbox.to"), value: email.to },
  ];
  if (email.replyTo) {
    details.push({ label: t("outbox.replyTo"), value: email.replyTo });
  }

  return (
    <li>
      <DisclosureRow summary={summary}>
        <DetailList items={details} />
        {email.html ? <HtmlPreview html={email.html} title={email.subject} /> : null}
        <CodeBlock label={t("outbox.text")} code={email.text} />
        <CodeBlock label={t("outbox.headers")} code={headerLines(email.headers)} emptyText={t("outbox.noHeaders")} />
        <Attachments email={email} />
      </DisclosureRow>
    </li>
  );
}

/** The HTML part as the customer's mail program would show it. A sandboxed frame runs no script in it. */
function HtmlPreview({ html, title }: { html: string; title: string }) {
  const { t } = useTranslation("email");
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium text-ink">{t("outbox.html")}</span>
      <iframe sandbox="" srcDoc={html} title={title} className="h-64 w-full rounded-control border border-line bg-white" />
    </div>
  );
}

function Attachments({ email }: { email: OutboxEmail }) {
  const { t } = useTranslation("email");
  if (email.attachments.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium text-ink">{t("outbox.attachments")}</span>
      <ul className="flex flex-col gap-1">
        {email.attachments.map((file) => (
          <li key={file.fileName} className="flex items-center gap-2 text-[13px] text-text">
            <Paperclip className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
            <span className="min-w-0 truncate">{file.fileName}</span>
            <span className="text-muted tabular-nums">{formatBytes(file.sizeBytes)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
