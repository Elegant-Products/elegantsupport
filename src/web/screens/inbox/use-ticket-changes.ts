import { useTranslation } from "react-i18next";
import type { Assignee, Id, TicketPriority, TicketStatus } from "../../../shared/types";
import { useUpdateTicket } from "../../api/queries";
import type { TicketPatch } from "../../api";
import { useToast } from "../../components/toast";

/**
 * The changes an agent makes to a ticket's properties, each with its toast.
 * The header (Close, Reopen, Shift+M), the properties card and the composer's
 * Send and close all change the ticket through this, so the messages can't
 * drift apart.
 */
export function useTicketChanges(ticketId: Id) {
  const { t } = useTranslation("inbox");
  const updateTicket = useUpdateTicket();
  const { showToast } = useToast();

  function update(patch: TicketPatch, successMessage: string) {
    updateTicket.mutate({ ticketId, patch }, { onSuccess: () => showToast(successMessage) });
  }

  function setStatus(status: TicketStatus) {
    update({ status }, t("ticket.statusChanged", { status: t(`common:status.${status}`) }));
  }

  function setPriority(priority: TicketPriority) {
    update({ priority }, t("ticket.statusChanged", { status: t(`common:priority.${priority}`) }));
  }

  /** Assigns the ticket to an agent or the AI teammate; `name` is who the toast names. */
  function assign(assignee: Assignee, name: string) {
    update({ assignee }, t("ticket.assigned", { name }));
  }

  function unassign() {
    update({ assignee: { kind: "none" } }, t("ticket.unassigned"));
  }

  /** Tags change without a toast: the chips show the change. */
  function setTags(tagIds: Id[]) {
    updateTicket.mutate({ ticketId, patch: { tagIds } });
  }

  /** Send and close: no toast of its own, because the composer's "Sent" toast already covers it. */
  function closeAfterSending() {
    updateTicket.mutate({ ticketId, patch: { status: "closed" } });
  }

  return { setStatus, setPriority, assign, unassign, setTags, closeAfterSending, failed: updateTicket.isError };
}
