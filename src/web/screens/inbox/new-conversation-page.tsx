import { useTranslation } from "react-i18next";
import { Mail } from "lucide-react";
import { useMailboxes } from "../../api/queries";
import { ButtonLink } from "../../components/button";
import { EmptyCard, PageFrame, PageHeader } from "../../components/layout";
import { SectionError, Skeleton } from "../../components/states";
import { NewConversationForm } from "./new-conversation-form";

/** /inbox/new: an agent writes the first email of a conversation. The form waits for the mailboxes, because From needs them. */
export function NewConversationPage() {
  const { t } = useTranslation("inbox");
  const mailboxes = useMailboxes();

  return (
    <PageFrame width="narrow">
      <PageHeader title={t("newConversation.title")} description={t("newConversation.description")} />
      <MailboxesGate mailboxes={mailboxes} />
    </PageFrame>
  );
}

function MailboxesGate({ mailboxes }: { mailboxes: ReturnType<typeof useMailboxes> }) {
  const { t } = useTranslation("inbox");

  if (mailboxes.isPending) {
    return <FormSkeleton />;
  }
  if (mailboxes.isError || !mailboxes.data) {
    return <SectionError what={t("newConversation.mailboxesWhat")} onRetry={() => void mailboxes.refetch()} retrying={mailboxes.isFetching} />;
  }
  if (mailboxes.data.length === 0) {
    return (
      <EmptyCard
        icon={<Mail className="size-5" />}
        title={t("newConversation.noMailbox.title")}
        body={t("newConversation.noMailbox.body")}
        action={<ButtonLink to="/settings/mailboxes?new=1">{t("newConversation.noMailbox.action")}</ButtonLink>}
      />
    );
  }
  return <NewConversationForm mailboxes={mailboxes.data} />;
}

function FormSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true">
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-48 w-full" />
    </div>
  );
}
