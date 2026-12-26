import { useTranslation } from "react-i18next";
import type { Assignee, Id, TicketPatch, TicketPriority, TicketStatus, TicketSummary } from "../../../shared/types";
import { useUpdateTicket } from "../../api/queries";
import { useToast } from "../../components/toast";
import { formatDateTime } from "../../lib/format";
import { errorMessage } from "../../lib/validation";

/**
 * The changes an agent makes to a ticket's properties, each with its toast.
 * The header (Close, Reopen, Shift+M, Unsnooze), the properties card, the
 * Snooze dialog and the composer's Send and close all change the ticket
 * through this, so the messages can't drift apart. Every change shows
 * straight away; the toast follows once it's saved.
 */
export function useTicketChanges(ticket: TicketSummary) {
  const ticketId = ticket.id;
  const { t } = useTranslation("inbox");
  const updateTicket = useUpdateTicket();
  const { showToast } = useToast();

  /**
   * Saves the change. If that fails the ticket goes back to how it was, and a toast says so with
   * Retry: the change already looked done, so the agent may be on another ticket by now.
   */
  async function update(patch: TicketPatch, successMessage: string | null) {
    try {
      await updateTicket.mutateAsync({ ticketId, patch });
    } catch (error) {
      const message = errorMessage(error, t("ticket.changeFailed", { number: ticket.number })) ?? "";
      showToast(message, "error", { label: t("common:actions.retry"), onSelect: () => void update(patch, successMessage) });
      return;
    }
    if (successMessage) {
      showToast(successMessage);
    }
  }

  function setStatus(status: TicketStatus) {
    void update({ status }, t("ticket.statusChanged", { status: t(`common:status.${status}`) }));
  }

  function setPriority(priority: TicketPriority) {
    void update({ priority }, t("ticket.statusChanged", { status: t(`common:priority.${priority}`) }));
  }

  /** Assigns the ticket to an agent or the AI teammate; `name` is who the toast names. */
  function assign(assignee: Assignee, name: string) {
    void update({ assignee }, t("ticket.assigned", { name }));
  }

  function unassign() {
    void update({ assignee: { kind: "none" } }, t("ticket.unassigned"));
  }

  /** Tags change without a success toast: the chips show the change. */
  function setTags(tagIds: Id[]) {
    void update({ tagIds }, null);
  }

  /** Snoozes the ticket until the given time; `onSnoozed` runs once it's saved, for moving on to the next ticket. */
  function snooze(until: string, onSnoozed: () => void) {
    updateTicket.mutate(
      { ticketId, patch: { snoozedUntil: until } },
      {
        onSuccess: () => {
          showToast(t("snooze.snoozed", { time: formatDateTime(until) }));
          onSnoozed();
        },
      },
    );
  }

  /** Brings a snoozed ticket back now. */
  function unsnooze() {
    void update({ snoozedUntil: null }, t("snooze.woken"));
  }

  /** Send and close: no toast of its own, because the composer's "Sent" toast already covers it. */
  function closeAfterSending() {
    updateTicket.mutate({ ticketId, patch: { status: "closed" } });
  }

  return {
    setStatus,
    setPriority,
    assign,
    unassign,
    setTags,
    snooze,
    unsnooze,
    closeAfterSending,
    saving: updateTicket.isPending,
    error: updateTicket.error,
  };
}
