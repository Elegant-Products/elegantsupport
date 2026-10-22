import { useTranslation } from "react-i18next";
import { Inbox, Mail, MessageCircle, SquarePen } from "lucide-react";
import { ButtonLink } from "../../components/button";
import { EmptyState } from "../../components/states";

/** The inbox of a workspace that has never had a conversation: why it's empty, and the three ways to get the first one. */
export function FirstRunEmptyState() {
  const { t } = useTranslation("inbox");
  const pointers = (
    <div className="flex flex-wrap justify-center gap-2">
      <ButtonLink to="/settings/mailboxes" size="small" icon={<Mail className="size-4" aria-hidden="true" />}>
        {t("empty.firstRun.connectEmail")}
      </ButtonLink>
      <ButtonLink to="/settings/widget" size="small" icon={<MessageCircle className="size-4" aria-hidden="true" />}>
        {t("empty.firstRun.installWidget")}
      </ButtonLink>
      <ButtonLink to="/inbox/new" size="small" icon={<SquarePen className="size-4" aria-hidden="true" />}>
        {t("empty.firstRun.startConversation")}
      </ButtonLink>
    </div>
  );
  return <EmptyState icon={<Inbox className="size-5" />} title={t("empty.firstRun.title")} body={t("empty.firstRun.body")} action={pointers} />;
}
