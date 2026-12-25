import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { AuthorMark } from "./author-mark";
import { messagePreview } from "./reply-text";
import type { ChatReply } from "./use-held-chat";

interface ReplyPopupProps {
  reply: ChatReply;
  brandColor: string;
  onOpen: () => void;
  onDismiss: () => void;
}

/** A reply that arrived while the widget is closed, above the launcher. Pressing it opens the chat; × only hides it, and the launcher keeps its count. */
export function ReplyPopup({ reply, brandColor, onOpen, onDismiss }: ReplyPopupProps) {
  const { t } = useTranslation("widget");
  return (
    <div
      role="status"
      className="flex w-[320px] max-w-full items-start rounded-2xl bg-widget-bg font-medium text-widget-text shadow-[0_10px_32px_rgb(20_28_60/0.2)]"
    >
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl py-3.5 pl-3.5 text-left">
        <AuthorMark size="large" name={reply.author} ai={reply.ai} photoUrl={reply.photoUrl} brandColor={brandColor} />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-[14px] font-semibold">{reply.author}</span>
          <span className="line-clamp-2 text-[14px] break-words">{messagePreview(reply)}</span>
        </span>
      </button>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={t("chat.dismissReply")}
        className="m-1.5 flex size-7 shrink-0 items-center justify-center rounded-md text-widget-muted hover:bg-widget-sunken"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
