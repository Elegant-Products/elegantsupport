import { useState } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import type { Ticket, TicketSummary } from "../../../shared/types";
import { useCustomerTickets, useMergeTicket } from "../../api/queries";
import { Button } from "../../components/button";
import { ChoiceGroup } from "../../components/choice-group";
import { TextInput } from "../../components/fields";
import { Modal } from "../../components/modal";
import { InlineMessage, SectionError, SkeletonRows } from "../../components/states";
import { useToast } from "../../components/toast";
import { firstName, relativeTime } from "../../lib/format";
import { errorMessage } from "../../lib/validation";
import { ticketPath } from "./links";

/** The tickets this one can merge into: the customer's others, leaving out ones already merged away. */
function mergeTargets(tickets: TicketSummary[], source: Ticket): TicketSummary[] {
  const targets: TicketSummary[] = [];
  for (const candidate of tickets) {
    if (candidate.id !== source.id && candidate.mergedInto === null) {
      targets.push(candidate);
    }
  }
  return targets;
}

function matchesSearch(ticket: TicketSummary, search: string): boolean {
  const needle = search.trim().toLowerCase();
  if (needle === "") {
    return true;
  }
  return `${ticket.subject} #${ticket.number} ${ticket.number}`.toLowerCase().includes(needle);
}

function targetOptions(tickets: TicketSummary[], search: string, t: TFunction) {
  const options: Array<{ value: string; label: string; description: string }> = [];
  for (const ticket of tickets) {
    if (matchesSearch(ticket, search)) {
      options.push({
        value: ticket.id,
        label: t("merge.option", { number: ticket.number, subject: ticket.subject }),
        description: t("merge.optionMeta", { status: t(`common:status.${ticket.status}`), time: relativeTime(ticket.lastMessageAt, t) }),
      });
    }
  }
  return options;
}

interface MergeModalProps {
  ticket: Ticket;
  open: boolean;
  onClose: () => void;
}

/**
 * "Merge into…": pick another conversation with the same customer, then
 * confirm, because a merge can't be undone. Opens the target once it's done.
 */
export function MergeModal({ ticket, open, onClose }: MergeModalProps) {
  const { t } = useTranslation("inbox");
  const navigate = useNavigate();
  const { showToast } = useToast();
  const mergeTicket = useMergeTicket();
  const [targetId, setTargetId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pickError, setPickError] = useState<string | null>(null);
  const customerTickets = useCustomerTickets(ticket.customerId);
  const targets = mergeTargets(customerTickets.data ?? [], ticket);
  const target = targets.find((candidate) => candidate.id === targetId);

  function continueToConfirm() {
    if (!target) {
      setPickError(t("merge.choose"));
      return;
    }
    setConfirming(true);
  }

  /**
   * Awaited rather than given onSuccess: once the merge lands, this ticket
   * re-renders as merged and the header holding this modal goes away, and a
   * mutation's per-call callbacks don't run after their component unmounts.
   */
  async function merge() {
    if (!target) {
      return;
    }
    try {
      const merged = await mergeTicket.mutateAsync({ sourceId: ticket.id, targetId: target.id });
      onClose();
      showToast(t("merge.done", { number: merged.number }));
      navigate(ticketPath(merged.id, merged.status, merged.snoozedUntil));
    } catch {
      // The failure shows in the footer, read from mergeTicket.error.
    }
  }

  if (confirming && target) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title={t("merge.confirmTitle", { source: ticket.number, target: target.number })}
        description={t("merge.confirmBody", { source: ticket.number, target: target.number })}
        footer={
          <>
            {mergeTicket.isError ? (
              <span className="mr-auto self-center">
                <InlineMessage tone="error">{errorMessage(mergeTicket.error, t("merge.failed"))}</InlineMessage>
              </span>
            ) : null}
            <Button onClick={() => setConfirming(false)} disabled={mergeTicket.isPending}>
              {t("merge.back")}
            </Button>
            <Button variant="danger" onClick={() => void merge()} loading={mergeTicket.isPending}>
              {t("merge.confirm")}
            </Button>
          </>
        }
      />
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      width="wide"
      title={t("merge.title")}
      description={t("merge.description", { name: firstName(ticket.customerName) })}
      footer={
        <>
          <Button onClick={onClose}>{t("common:actions.cancel")}</Button>
          <Button variant="primary" onClick={continueToConfirm}>
            {t("merge.next")}
          </Button>
        </>
      }
    >
      <TargetPicker
        ticket={ticket}
        customerTickets={customerTickets}
        targets={targets}
        targetId={targetId}
        error={pickError}
        onPick={(id) => {
          setTargetId(id);
          setPickError(null);
        }}
      />
    </Modal>
  );
}

interface TargetPickerProps {
  ticket: Ticket;
  customerTickets: ReturnType<typeof useCustomerTickets>;
  targets: TicketSummary[];
  targetId: string | null;
  error: string | null;
  onPick: (ticketId: string) => void;
}

/** The search box and the customer's other conversations, with their own loading, error and empty states. */
function TargetPicker({ ticket, customerTickets, targets, targetId, error, onPick }: TargetPickerProps) {
  const { t } = useTranslation("inbox");
  const [search, setSearch] = useState("");
  const name = firstName(ticket.customerName);

  if (customerTickets.isPending) {
    return <SkeletonRows rows={3} />;
  }
  if (customerTickets.isError) {
    return <SectionError what={t("merge.what", { name })} onRetry={() => void customerTickets.refetch()} retrying={customerTickets.isFetching} />;
  }
  if (targets.length === 0) {
    return <p className="text-[13px] text-muted">{t("merge.empty", { name })}</p>;
  }

  const options = targetOptions(targets, search, t);
  return (
    <div className="flex max-h-[min(420px,60vh)] flex-col gap-3">
      <TextInput
        search
        compact
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={t("merge.search")}
        aria-label={t("merge.search")}
      />
      <div className="min-h-0 overflow-y-auto">
        {options.length === 0 ? <p className="text-[13px] text-muted">{t("merge.noMatches", { query: search })}</p> : null}
        {options.length > 0 ? <ChoiceGroup label={t("merge.into")} value={targetId} options={options} onChange={onPick} error={error} /> : null}
      </div>
    </div>
  );
}
