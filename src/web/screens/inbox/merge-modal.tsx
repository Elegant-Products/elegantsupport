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

/** The tickets that move into `target`: every ticket being merged except the target itself. */
function sourcesFor(tickets: TicketSummary[], target: TicketSummary): TicketSummary[] {
  return tickets.filter((ticket) => ticket.id !== target.id);
}

/**
 * The tickets these can merge into: the customer's conversations, leaving out
 * ones already merged away and a lone ticket itself. When several are being
 * merged, one of them can be the target and the others move into it.
 */
function mergeTargets(customerTickets: TicketSummary[], tickets: TicketSummary[]): TicketSummary[] {
  const targets: TicketSummary[] = [];
  for (const candidate of customerTickets) {
    if (candidate.mergedInto === null && sourcesFor(tickets, candidate).length > 0) {
      targets.push(candidate);
    }
  }
  return targets;
}

function numbersOf(tickets: TicketSummary[]): string {
  return tickets.map((ticket) => `#${ticket.number}`).join(", ");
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
  /** One ticket from its header, or several of the same customer's from the list's bulk actions. */
  tickets: TicketSummary[];
  open: boolean;
  onClose: () => void;
  /** Runs once every ticket has merged and the target has opened. */
  onMerged?: () => void;
}

/**
 * "Merge into…": pick another conversation with the same customer, then
 * confirm, because a merge can't be undone. Opens the target once it's done.
 */
export function MergeModal({ tickets, open, onClose, onMerged }: MergeModalProps) {
  const { t } = useTranslation("inbox");
  const navigate = useNavigate();
  const { showToast } = useToast();
  const mergeTicket = useMergeTicket();
  const [targetId, setTargetId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pickError, setPickError] = useState<string | null>(null);
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [mergedIds, setMergedIds] = useState<string[]>([]);
  const [merging, setMerging] = useState(false);
  const customer = tickets[0];
  const customerTickets = useCustomerTickets(customer.customerId);
  const targets = mergeTargets(customerTickets.data ?? [], tickets);
  const target = targets.find((candidate) => candidate.id === targetId);
  const isSingle = tickets.length === 1;

  function continueToConfirm() {
    if (!target) {
      setPickError(t("merge.choose"));
      return;
    }
    setConfirming(true);
  }

  /** The sources not merged yet, so trying again after a failure skips the ones already done. */
  function sourcesLeft(chosen: TicketSummary): TicketSummary[] {
    return sourcesFor(tickets, chosen).filter((ticket) => !mergedIds.includes(ticket.id));
  }

  function doneMessage(chosen: TicketSummary): string {
    if (isSingle) {
      return t("merge.done", { number: chosen.number });
    }
    return t("merge.doneMany", { count: sourcesFor(tickets, chosen).length, number: chosen.number });
  }

  /**
   * One merge per source, in turn. Awaited rather than given onSuccess: once
   * a merge lands, a ticket's header holding this modal goes away, and a
   * mutation's per-call callbacks don't run after their component unmounts.
   */
  async function merge() {
    if (!target) {
      return;
    }
    setMerging(true);
    setMergeError(null);
    let merged: Ticket | null = null;
    for (const source of sourcesLeft(target)) {
      try {
        merged = await mergeTicket.mutateAsync({ sourceId: source.id, targetId: target.id });
        setMergedIds((current) => [...current, source.id]);
      } catch (error) {
        setMergeError(t("merge.failedOne", { number: source.number, reason: errorMessage(error, t("merge.failed")) }));
        setMerging(false);
        return;
      }
    }
    setMerging(false);
    onClose();
    showToast(doneMessage(target));
    if (merged) {
      navigate(ticketPath(merged.id, merged.status, merged.snoozedUntil));
    }
    onMerged?.();
  }

  if (confirming && target) {
    const sources = sourcesFor(tickets, target);
    let title = t("merge.confirmTitle", { source: customer.number, target: target.number });
    let description = t("merge.confirmBody", { source: customer.number, target: target.number });
    if (!isSingle) {
      title = t("merge.confirmTitleMany", { count: sources.length, target: target.number });
      description = t("merge.confirmBodyMany", { count: sources.length, sources: numbersOf(sources), target: target.number });
    }
    return (
      <Modal
        open={open}
        onClose={onClose}
        title={title}
        description={description}
        footer={
          <>
            {mergeError ? (
              <span className="mr-auto self-center">
                <InlineMessage tone="error">{mergeError}</InlineMessage>
              </span>
            ) : null}
            <Button onClick={() => setConfirming(false)} disabled={merging}>
              {t("merge.back")}
            </Button>
            <Button variant="danger" onClick={() => void merge()} loading={merging}>
              {t("merge.confirm")}
            </Button>
          </>
        }
      />
    );
  }

  let description = t("merge.description", { name: firstName(customer.customerName) });
  if (!isSingle) {
    description = t("merge.descriptionMany", { count: tickets.length, name: firstName(customer.customerName) });
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      width="wide"
      title={t("merge.title")}
      description={description}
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
        customerName={customer.customerName}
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
  customerName: string;
  customerTickets: ReturnType<typeof useCustomerTickets>;
  targets: TicketSummary[];
  targetId: string | null;
  error: string | null;
  onPick: (ticketId: string) => void;
}

/** The search box and the customer's other conversations, with their own loading, error and empty states. */
function TargetPicker({ customerName, customerTickets, targets, targetId, error, onPick }: TargetPickerProps) {
  const { t } = useTranslation("inbox");
  const [search, setSearch] = useState("");
  const name = firstName(customerName);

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
