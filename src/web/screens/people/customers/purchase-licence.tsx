import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, Copy } from "lucide-react";
import { licenceName } from "../../../../shared/stores";
import type { StoreLicence, Ticket, TicketLicenceRef } from "../../../../shared/types";
import { useCopyLicenceKey, useLicenceSites } from "../../../api/queries";
import type { BadgeTone } from "../../../components/badges";
import { Button, IconButton } from "../../../components/button";
import { ConfirmDialog, Modal } from "../../../components/modal";
import { PropertyList, PropertyRow, PropertyTextRow } from "../../../components/property-list";
import { SectionError, SkeletonRows } from "../../../components/states";
import { useToast } from "../../../components/toast";
import { copyText } from "../../../lib/clipboard";
import { cx } from "../../../lib/cx";
import { formatDate, formatNumber } from "../../../lib/format";
import { useCan } from "../../../lib/permissions";
import { errorMessage } from "../../../lib/validation";
import { ExtendLicenceButton, RemoveSiteButton, ReplaceKeyButton } from "./licence-changes";
import { PurchaseRecordRow, type StoreAdmin } from "./purchase-record-row";

const LICENCE_TONES: Record<string, BadgeTone> = { active: "success", expired: "warn", disabled: "neutral" };

interface PurchaseLicenceProps {
  admin: StoreAdmin;
  licence: StoreLicence;
  /** The ticket the card is on. Null on the customer page, where a key can't be copied: there is no ticket to record it on. */
  ticket: Ticket | null;
}

/** Product and status, when it expires, the sites using it, and its key's last four characters. */
export function PurchaseLicence({ admin, licence, ticket }: PurchaseLicenceProps) {
  const { t } = useTranslation("stores");
  const canChange = useCanChangeLicence(admin, ticket);
  let expires = t("card.lifetime");
  if (licence.expiresAt !== null) {
    expires = formatDate(licence.expiresAt);
  }
  return (
    <PropertyList>
      <PurchaseRecordRow
        admin={admin}
        kind="licence"
        id={licence.id}
        name={licenceName(licence)}
        status={licence.status}
        tone={LICENCE_TONES[licence.status] ?? "neutral"}
      />
      <PropertyRow label={t("card.expires")}>
        <span className="text-[13px] text-ink">{expires}</span>
        {ticket !== null && canChange && licence.expiresAt !== null ? (
          <ExtendLicenceButton licence={licence} licenceRef={refOf(admin, licence, ticket)} ticket={ticket} expiresAt={licence.expiresAt} />
        ) : null}
      </PropertyRow>
      <SitesRow admin={admin} licence={licence} ticket={ticket} />
      <PropertyRow label={t("card.key")}>
        <span className="text-[13px] text-ink">{t("card.keyEnding", { ending: licence.keyEnding })}</span>
        {ticket !== null && canRecordOn(ticket) ? <CopyKeyButton licence={licence} licenceRef={refOf(admin, licence, ticket)} ticket={ticket} /> : null}
        {ticket !== null && canChange ? <ReplaceKeyButton licence={licence} licenceRef={refOf(admin, licence, ticket)} ticket={ticket} /> : null}
      </PropertyRow>
    </PropertyList>
  );
}

/** The workspace allows it for this store, the person's role has it, and the ticket can record it. */
function useCanChangeLicence(admin: StoreAdmin, ticket: Ticket | null): boolean {
  const hasPermission = useCan("changeLicences");
  return admin.licenceActions && hasPermission && ticket !== null && canRecordOn(ticket);
}

/** A ticket in Trash, or merged into another, can't be changed, so nothing can be recorded on it. */
function canRecordOn(ticket: Ticket): boolean {
  return ticket.trashedAt === null && ticket.mergedInto === null;
}

function refOf(admin: StoreAdmin, licence: StoreLicence, ticket: Ticket): TicketLicenceRef {
  return { ticketId: ticket.id, connector: admin.connector, licenceId: licence.id };
}

// ---------- The sites using it ----------

/** "3 of 3". On a ticket it opens the list of sites. */
function SitesRow({ admin, licence, ticket }: PurchaseLicenceProps) {
  const { t } = useTranslation("stores");
  const listId = useId();
  const [open, setOpen] = useState(false);

  const used = formatNumber(licence.sitesUsed);
  let count = t("card.sitesUnlimited", { used });
  if (licence.siteLimit !== null) {
    count = t("card.sitesOf", { used, limit: formatNumber(licence.siteLimit) });
  }
  if (ticket === null) {
    return <PropertyTextRow label={t("card.sites")} value={count} />;
  }

  let toggleLabel = t("licence.showSites", { name: licenceName(licence) });
  if (open) {
    toggleLabel = t("licence.hideSites", { name: licenceName(licence) });
  }
  return (
    <div>
      <PropertyRow label={t("card.sites")}>
        <span className="text-[13px] text-ink">{count}</span>
        <IconButton size="small" label={toggleLabel} aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)}>
          <ChevronDown className={cx("size-4 transition-transform", open && "rotate-180")} aria-hidden="true" />
        </IconButton>
      </PropertyRow>
      <div id={listId}>{open ? <LicenceSites admin={admin} licence={licence} ticket={ticket} /> : null}</div>
    </div>
  );
}

function LicenceSites({ admin, licence, ticket }: { admin: StoreAdmin; licence: StoreLicence; ticket: Ticket }) {
  const { t } = useTranslation("stores");
  const licenceRef = refOf(admin, licence, ticket);
  const canChange = useCanChangeLicence(admin, ticket);
  const sites = useLicenceSites(licenceRef);

  if (sites.isPending) {
    return <SkeletonRows rows={1} />;
  }
  if (sites.isError) {
    return <SectionError what={t("licence.sites")} onRetry={() => void sites.refetch()} retrying={sites.isFetching} />;
  }
  if (sites.data.length === 0) {
    return <p className="px-2.5 pb-2.5 text-[13px] text-muted">{t("licence.noSites")}</p>;
  }
  return (
    <ul className="flex flex-col gap-1.5 px-2.5 pb-2.5">
      {sites.data.map((site) => (
        <li key={site.id} className="flex items-start justify-between gap-2 text-[13px] text-ink">
          <span className="flex min-w-0 flex-col">
            <span className="break-words">{site.address}</span>
            {site.isLocal ? <span className="text-muted">{t("licence.localSite")}</span> : null}
          </span>
          {canChange ? <RemoveSiteButton licence={licence} licenceRef={licenceRef} ticket={ticket} site={site} /> : null}
        </li>
      ))}
    </ul>
  );
}

// ---------- Copying the key ----------

interface CopyKeyButtonProps {
  licence: StoreLicence;
  licenceRef: TicketLicenceRef;
  ticket: Ticket;
}

/** Reads the whole key from the store and copies it. Asks first when the customer's email isn't confirmed. */
function CopyKeyButton({ licence, licenceRef, ticket }: CopyKeyButtonProps) {
  const { t } = useTranslation("stores");
  const { showToast } = useToast();
  const copyKey = useCopyLicenceKey(licenceRef);
  const [confirming, setConfirming] = useState(false);
  /** The key, only while the browser won't let us copy it and the agent has to. */
  const [keyToCopy, setKeyToCopy] = useState<string | null>(null);

  function copyNow() {
    copyKey.mutate(undefined, {
      onSuccess: async ({ key }) => {
        setConfirming(false);
        if (await copyText(key)) {
          showToast(t("licence.copied"));
        } else {
          setKeyToCopy(key);
        }
      },
      onError: (error) => {
        // The dialog shows its own error; without it, a toast does.
        if (!confirming) {
          showToast(errorMessage(error, t("licence.copyFailed")) ?? t("licence.copyFailed"));
        }
      },
    });
  }

  function start() {
    copyKey.reset();
    if (ticket.customerEmailConfirmed) {
      copyNow();
    } else {
      setConfirming(true);
    }
  }

  return (
    <>
      <IconButton size="small" label={t("licence.copyKey", { name: licenceName(licence) })} onClick={start} disabled={copyKey.isPending}>
        <Copy className="size-4" aria-hidden="true" />
      </IconButton>
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={copyNow}
        title={t("licence.confirmCopy.title")}
        body={t("licence.confirmCopy.body", { name: ticket.customerName })}
        confirmLabel={t("licence.confirmCopy.action")}
        loading={copyKey.isPending}
        error={errorMessage(copyKey.error, t("licence.copyFailed"))}
      />
      <Modal
        open={keyToCopy !== null}
        onClose={() => setKeyToCopy(null)}
        title={t("licence.manualCopy.title")}
        description={t("licence.manualCopy.body")}
        footer={<Button onClick={() => setKeyToCopy(null)}>{t("licence.manualCopy.done")}</Button>}
      >
        <p className="rounded-control bg-sunken p-3 font-mono text-[13px] break-all text-ink select-all">{keyToCopy}</p>
      </Modal>
    </>
  );
}
