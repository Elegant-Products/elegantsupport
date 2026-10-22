import { useTranslation } from "react-i18next";
import { MessageCircle } from "lucide-react";
import type { Ticket } from "../../../shared/types";
import { useAcceptChat } from "../../api/queries";
import { Button } from "../../components/button";
import { InlineMessage } from "../../components/states";
import { useToast } from "../../components/toast";
import { firstName } from "../../lib/format";
import { useShortcut } from "../../shortcuts/handlers";
import { ShortcutHint } from "../../shortcuts/shortcut-hint";
import { waitingSince } from "../../../shared/inbox-views";
import { WaitingChip } from "./chat-status";

/**
 * Takes the composer's place while a chat waits for a person. Accepting
 * assigns the chat to you and tells the customer you joined; then the
 * composer comes back.
 */
export function AcceptChatBar({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation("inbox");
  const { showToast } = useToast();
  const acceptChat = useAcceptChat();
  const customerFirstName = firstName(ticket.customerName);
  const since = waitingSince(ticket);

  function accept() {
    if (acceptChat.isPending) {
      return;
    }
    acceptChat.mutate(ticket.id, { onSuccess: () => showToast(t("chat.accepted")) });
  }

  useShortcut("chat.accept", accept);

  return (
    <div className="border-t border-line bg-surface px-(--es-column-gutter) py-4">
      <div className="mx-auto flex max-w-3xl flex-col gap-3">
        {/* The text keeps at least 16rem. When the line is tighter, the badge and the button wrap together onto their own line. */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-0.5">
            <p className="font-semibold text-ink">{t("chat.acceptTitle", { name: customerFirstName })}</p>
            <p className="text-[13px] text-muted">{t("chat.acceptBody", { name: customerFirstName })}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {since ? <WaitingChip since={since} /> : null}
            <Button variant="primary" icon={<MessageCircle className="size-4" />} loading={acceptChat.isPending} onClick={accept}>
              {t("chat.accept")}
              <ShortcutHint actionId="chat.accept" />
            </Button>
          </div>
        </div>
        {acceptChat.isError ? <InlineMessage tone="error">{t("chat.acceptFailed")}</InlineMessage> : null}
      </div>
    </div>
  );
}
