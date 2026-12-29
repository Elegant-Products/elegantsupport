import { useEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, FileWarning, MessagesSquare, StickyNote } from "lucide-react";
import type { Message, Ticket, TicketRef } from "../../../shared/types";
import { useAgents, useMailboxes, useReplyDraft, useTicket } from "../../api/queries";
import { AttachmentList } from "../../components/attachment";
import { ButtonLink } from "../../components/button";
import { LinkedText } from "../../components/linked-text";
import { Callout } from "../../components/callout";
import { inboxPath } from "./links";
import { Avatar } from "../../components/badges";
import { TypingIndicator } from "../../components/presence";
import { EmptyState, SectionError, Skeleton } from "../../components/states";
import { avatarForPerson } from "../../lib/agent-avatar";
import { firstName, formatDateTime, relativeTime } from "../../lib/format";
import { cx } from "../../lib/cx";
import { isNotFound } from "../../lib/validation";
import { useReadTicketNotifications } from "../../notifications/use-read-ticket-notifications";
import { RestoreButton } from "../../trash/restore-button";
import { TrashedNotice } from "../../trash/trashed-notice";
import { TicketHeader, TicketTitle } from "./ticket-header";
import { OriginalEmailButton } from "./original-email";
import { Composer } from "./composer";
import { ConversationEventLine } from "./chat-status";
import { RatingEventLine } from "./rating-event";
import { hiddenInOnePane } from "./inbox-layout";
import { FormattedText } from "../../components/formatted-text";
import { InboxSetupChecklist } from "../../setup/setup-page";

export function Conversation({ ticketId }: { ticketId: string | undefined }) {
  const { t } = useTranslation("inbox");
  const ticket = useTicket(ticketId);
  // Loaded before the composer shows, so a saved draft never arrives on top of what the agent started typing.
  const replyDraft = useReplyDraft(ticketId);
  useReadTicketNotifications(ticket.data?.id);

  if (!ticketId) {
    return (
      <div className={cx("flex min-w-0 flex-1 items-center justify-center bg-paper", hiddenInOnePane)}>
        <InboxSetupChecklist
          placeholder={<EmptyState icon={<MessagesSquare className="size-5" />} title={t("empty.noTicket.title")} body={t("empty.noTicket.body")} />}
        />
      </div>
    );
  }

  if (ticket.isPending || replyDraft.isPending) {
    return <ConversationSkeleton />;
  }

  if (isNotFound(ticket.error)) {
    return (
      <div className="flex min-w-0 flex-1 items-center justify-center bg-paper">
        <EmptyState icon={<FileWarning className="size-5" />} title={t("ticket.notFoundTitle")} body={t("ticket.notFoundBody")} />
      </div>
    );
  }

  // A thread that has loaded stays on screen when a later refresh fails; the next refresh brings it up to date.
  if (!ticket.data) {
    return (
      <div className="flex min-w-0 flex-1 items-start justify-center bg-paper p-6">
        <SectionError what={t("thread.label")} onRetry={() => void ticket.refetch()} retrying={ticket.isFetching} className="w-full max-w-lg" />
      </div>
    );
  }

  if (ticket.data.trashedAt !== null) {
    return <TrashedConversation ticket={ticket.data} trashedAt={ticket.data.trashedAt} />;
  }

  if (ticket.data.mergedInto !== null) {
    return <MergedConversation ticket={ticket.data} target={ticket.data.mergedInto} />;
  }

  return (
    <ConversationColumn>
      <TicketHeader ticket={ticket.data} />
      <Thread ticket={ticket.data} />
      <Composer key={ticket.data.id} ticket={ticket.data} savedDraft={replyDraft.data ?? null} />
    </ConversationColumn>
  );
}

/**
 * The column a conversation shows in. A size container named "conversation":
 * its header, thread and composer follow the column's width, not the
 * window's, and pad their sides with --es-column-gutter, which narrows to the
 * phone gutter when the column does (tokens.css).
 */
function ConversationColumn({ children }: { children: ReactNode }) {
  const { t } = useTranslation("inbox");
  return (
    <section aria-label={t("thread.label")} className="@container/conversation flex min-w-0 flex-1 flex-col bg-paper">
      {children}
    </section>
  );
}

/** A ticket in Trash, opened from there, by its address or a notification: the thread to read, and Restore instead of the controls and composer. */
function TrashedConversation({ ticket, trashedAt }: { ticket: Ticket; trashedAt: string }) {
  const { t } = useTranslation("inbox");
  return (
    <ConversationColumn>
      <div className="flex flex-col gap-3 border-b border-line bg-surface px-(--es-column-gutter) py-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="min-w-44 flex-1">
            <TicketTitle ticket={ticket} />
          </div>
          <RestoreButton size="small" target={{ kind: "conversation", id: ticket.id, name: ticket.subject }} />
        </div>
        <TrashedNotice trashedAt={trashedAt} title={t("trash:notice.conversation")} />
      </div>
      <Thread ticket={ticket} />
    </ConversationColumn>
  );
}

/** A ticket merged into another, opened by its old address: where its messages went, and the line that says so. */
function MergedConversation({ ticket, target }: { ticket: Ticket; target: TicketRef }) {
  const { t } = useTranslation("inbox");
  return (
    <ConversationColumn>
      <div className="flex flex-col gap-3 border-b border-line bg-surface px-(--es-column-gutter) py-4">
        <TicketTitle ticket={ticket} />
        <Callout tone="info" title={t("merge.noticeTitle", { number: target.number })}>
          <div className="flex flex-col items-start gap-2">
            <p>{t("merge.noticeBody", { number: target.number })}</p>
            <ButtonLink size="small" to={inboxPath({ view: "all" }, target.id)}>
              {t("merge.open", { number: target.number })}
            </ButtonLink>
          </div>
        </Callout>
      </div>
      <Thread ticket={ticket} />
    </ConversationColumn>
  );
}

/** Within about two lines of the end, counting the height the newest message just added. */
const NEAR_BOTTOM_PX = 240;

function isNearBottom(container: HTMLElement): boolean {
  const distance = container.scrollHeight - container.scrollTop - container.clientHeight;
  return distance < NEAR_BOTTOM_PX;
}

function Thread({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation("inbox");
  const mailboxes = useMailboxes();
  const mailbox = mailboxes.data?.find((m) => m.id === ticket.mailboxId);
  const scrollRef = useRef<HTMLDivElement>(null);
  const messageCount = ticket.messages.length;
  const customerTyping = ticket.chat?.customerTyping ?? false;
  const customerFirstName = firstName(ticket.customerName);

  const shownTicketId = useRef<string | null>(null);

  // Open a ticket on its newest message. After that, follow new messages (and
  // the typing line) only when already reading the bottom, so scrolling up to
  // read earlier messages isn't interrupted.
  useEffect(() => {
    const container = scrollRef.current;
    if (!container) {
      return;
    }
    const openedNewTicket = shownTicketId.current !== ticket.id;
    shownTicketId.current = ticket.id;
    if (openedNewTicket || isNearBottom(container)) {
      container.scrollTop = container.scrollHeight;
    }
  }, [ticket.id, messageCount, customerTyping]);

  return (
    <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex max-w-3xl flex-col gap-4 px-(--es-column-gutter) py-5">
        <p className="text-center text-xs text-muted">
          {t("ticket.opened", { time: relativeTime(ticket.createdAt, t) })}
          {mailbox ? ` · ${t("ticket.via", { mailbox: mailbox.supportAddress })}` : ""}
        </p>
        {ticket.messages.map((message) => (
          <ThreadItem key={message.id} message={message} customerName={ticket.customerName} />
        ))}
        {customerTyping ? <TypingIndicator label={t("chat.typing", { name: customerFirstName })} /> : null}
      </div>
    </div>
  );
}

function ThreadItem({ message, customerName }: { message: Message; customerName: string }) {
  if (message.event === "rated") {
    return <RatingEventLine message={message} />;
  }
  if (message.kind === "event") {
    return <ConversationEventLine message={message} />;
  }
  return <MessageBlock message={message} customerName={customerName} />;
}

/** A customer email from another address than the customer's: someone else on the thread, or a forged sender. */
function SentBy({ email, customer }: { email: string; customer: string }) {
  const { t } = useTranslation("inbox");
  return (
    <span className="inline-flex min-w-0 items-center gap-1 text-xs font-medium text-warn" title={t("thread.sentByHint", { email, customer })}>
      <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="truncate">{t("thread.sentBy", { email })}</span>
    </span>
  );
}

function MessageBlock({ message, customerName }: { message: Message; customerName: string }) {
  const { t } = useTranslation("inbox");
  const isNote = message.kind === "note";
  const isAi = message.authorId === "ai";
  const agents = useAgents();

  return (
    <article
      className={cx(
        "flex flex-col gap-3 rounded-panel border p-4",
        isNote ? "border-note-line bg-note-bg" : "border-line bg-surface",
        message.kind === "customer" ? "mr-8 @max-lg:mr-0" : "ml-8 @max-lg:ml-0",
      )}
    >
      <header className="flex items-center gap-2.5">
        <Avatar {...avatarForPerson(agents.data, message.authorId, message.authorName)} size={28} ai={isAi} />
        {/* The meta text sits beside the name, wraps under it when the card is narrow, and is cut short if even that line is too narrow. */}
        <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
          <span className="min-w-0 truncate font-semibold text-ink">{message.authorName}</span>
          {isNote ? (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-warn">
              <StickyNote className="size-3.5" aria-hidden="true" />
              {t("thread.internalNote")}
            </span>
          ) : null}
          {isAi && !isNote ? <span className="min-w-0 truncate text-xs text-muted">{t("thread.aiReply")}</span> : null}
          {message.sentBy !== null ? <SentBy email={message.sentBy} customer={customerName} /> : null}
        </div>
        <time dateTime={message.createdAt} title={formatDateTime(message.createdAt)} className="shrink-0 text-xs text-muted">
          {relativeTime(message.createdAt, t)}
        </time>
      </header>
      {message.body !== "" ? <MessageBody body={message.body} markdownLinks={message.kind === "reply"} /> : null}
      {message.signature ? <FormattedText markdown={message.signature} className="border-t border-line pt-3 text-[13px] text-muted" /> : null}
      {message.attachments.length > 0 ? <AttachmentList attachments={message.attachments} /> : null}
      {message.hasOriginalEmail ? <OriginalEmailButton messageId={message.id} /> : null}
      {message.delivery?.status === "failed" ? <NotDelivered problem={message.delivery.problem} /> : null}
    </article>
  );
}

/** An email reply that bounced, was refused or couldn't be sent, with the reason the email provider gave. */
function NotDelivered({ problem }: { problem: string }) {
  const { t } = useTranslation("inbox");
  return (
    <Callout tone="warn" title={t("thread.notDelivered")}>
      <p>{t("thread.notDeliveredBody")}</p>
      {problem !== "" ? <p className="text-[13px] text-muted">{t("thread.notDeliveredReason", { problem })}</p> : null}
    </Callout>
  );
}

/** Plain text with paragraphs, links and `inline code`; `markdownLinks` as in LinkedText. Customer email HTML is never rendered as-is. */
function MessageBody({ body, markdownLinks }: { body: string; markdownLinks: boolean }) {
  // Lines with only spaces count as blank, or an email's layout leaves tall gaps in the thread.
  const paragraphs = body.split(/\n\s*\n/);
  return (
    <div className="flex flex-col gap-2.5 text-sm leading-relaxed text-text">
      {paragraphs.map((paragraph, index) => (
        <p key={index} className="whitespace-pre-line">
          {withCodeAndLinks(paragraph, markdownLinks)}
        </p>
      ))}
    </div>
  );
}

const LINK_LOOK = "text-brand-ink underline";
/** A tracking link in a customer's email can run to hundreds of characters, so an address keeps to one line. Copying still takes all of it. */
const ADDRESS_LINK = `inline-block max-w-full truncate align-bottom ${LINK_LOOK}`;
const LABELLED_LINK = `wrap-anywhere ${LINK_LOOK}`;

/** The text with each `backticked` part shown as code, and the addresses in the rest as links. */
function withCodeAndLinks(text: string, markdownLinks: boolean): ReactNode[] {
  const linkClassName = markdownLinks ? LABELLED_LINK : ADDRESS_LINK;
  const parts: ReactNode[] = [];
  const pieces = text.split(/(`[^`]+`)/);
  for (let index = 0; index < pieces.length; index += 1) {
    const piece = pieces[index];
    const isCode = piece.startsWith("`") && piece.endsWith("`");
    if (isCode) {
      parts.push(
        <code key={index} className="rounded bg-sunken px-1 py-0.5 font-mono text-[13px] text-ink">
          {piece.slice(1, -1)}
        </code>,
      );
    } else {
      parts.push(<LinkedText key={index} text={piece} linkClassName={linkClassName} markdownLinks={markdownLinks} />);
    }
  }
  return parts;
}

function ConversationSkeleton() {
  return (
    <div className="@container/conversation flex min-w-0 flex-1 flex-col bg-paper" aria-busy="true">
      <div className="flex items-center gap-3 border-b border-line bg-surface px-(--es-column-gutter) py-3">
        <Skeleton className="h-5 flex-1" />
        <Skeleton className="h-8 w-32" />
      </div>
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-(--es-column-gutter) py-5">
        {[0, 1].map((index) => (
          <div key={index} className="flex flex-col gap-3 rounded-panel border border-line bg-surface p-4">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-5/6" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        ))}
      </div>
    </div>
  );
}
