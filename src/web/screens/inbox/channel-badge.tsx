import { useTranslation } from "react-i18next";
import { Mail, MessagesSquare, PanelBottom } from "lucide-react";
import type { TicketChannel } from "../../../shared/types";
import { Badge } from "../../components/badges";

/** Where a ticket came from: an email, the widget's contact form, or a live chat. */
export function ChannelBadge({ channel }: { channel: TicketChannel }) {
  const { t } = useTranslation("inbox");
  if (channel === "chat") {
    return (
      <Badge tone="info">
        <MessagesSquare className="size-3" aria-hidden="true" />
        {t("channels.chat")}
      </Badge>
    );
  }
  if (channel === "widget") {
    return (
      <Badge>
        <PanelBottom className="size-3" aria-hidden="true" />
        {t("channels.widget")}
      </Badge>
    );
  }
  return (
    <Badge>
      <Mail className="size-3" aria-hidden="true" />
      {t("channels.email")}
    </Badge>
  );
}

/** Just the icon, for tight spaces like the ticket list. Email tickets show nothing, since most tickets are email. */
export function ChannelIcon({ channel }: { channel: TicketChannel }) {
  const { t } = useTranslation("inbox");
  if (channel === "chat") {
    return <MessagesSquare className="size-3.5 shrink-0 text-info" aria-label={t("channels.chat")} />;
  }
  if (channel === "widget") {
    return <PanelBottom className="size-3.5 shrink-0 text-muted" aria-label={t("channels.widget")} />;
  }
  return null;
}
