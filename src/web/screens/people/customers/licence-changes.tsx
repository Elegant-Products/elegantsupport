import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CalendarPlus, KeyRound, X } from "lucide-react";
import { extensionStart, latestExtension } from "../../../../shared/licence-extension";
import { licenceName } from "../../../../shared/stores";
import type { StoreLicence, StoreLicenceSite, Ticket, TicketLicenceRef } from "../../../../shared/types";
import { useExtendLicence, useRemoveLicenceSite, useReplaceLicenceKey } from "../../../api/queries";
import { Button, IconButton } from "../../../components/button";
import { Callout } from "../../../components/callout";
import { ChoiceGroup } from "../../../components/choice-group";
import { TextInput } from "../../../components/fields";
import { ConfirmDialog, Modal } from "../../../components/modal";
import { InlineMessage } from "../../../components/states";
import { useToast } from "../../../components/toast";
import { formatDate } from "../../../lib/format";
import { toDateTimeLocal } from "../../../lib/snooze-times";
import { errorMessage } from "../../../lib/validation";

/**
 * The three changes someone with the Change licences permission can make in the store:
 * remove a site, extend, and make a new key. Each is a small button that asks first.
 */

interface LicenceChangeProps {
  licence: StoreLicence;
  licenceRef: TicketLicenceRef;
  ticket: Ticket;
}

/** Shown in each dialog when the person writing may not own the address the licence belongs to. */
function UnconfirmedEmailWarning({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation("stores");
  if (ticket.customerEmailConfirmed) {
    return null;
  }
  return <Callout tone="warn">{t("licence.unconfirmedChange", { name: ticket.customerName })}</Callout>;
}

function DialogBody({ ticket, children }: { ticket: Ticket; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <p>{children}</p>
      <UnconfirmedEmailWarning ticket={ticket} />
    </div>
  );
}

// ---------- Removing a site ----------

export function RemoveSiteButton({ licence, licenceRef, ticket, site }: LicenceChangeProps & { site: StoreLicenceSite }) {
  const { t } = useTranslation("stores");
  const { showToast } = useToast();
  const removeSite = useRemoveLicenceSite(licenceRef, ticket.customerId);
  const [confirming, setConfirming] = useState(false);

  function start() {
    removeSite.reset();
    setConfirming(true);
  }

  function removeNow() {
    removeSite.mutate(site.id, {
      onSuccess: () => {
        setConfirming(false);
        showToast(t("licence.removeSite.done"));
      },
    });
  }

  return (
    <>
      <IconButton size="small" label={t("licence.removeSite.label", { site: site.address })} onClick={start}>
        <X className="size-4" aria-hidden="true" />
      </IconButton>
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={removeNow}
        title={t("licence.removeSite.title")}
        body={<DialogBody ticket={ticket}>{t("licence.removeSite.body", { site: site.address, name: licenceName(licence) })}</DialogBody>}
        confirmLabel={t("licence.removeSite.action")}
        danger
        loading={removeSite.isPending}
        error={errorMessage(removeSite.error, t("licence.changeFailed"))}
      />
    </>
  );
}

// ---------- A new key ----------

export function ReplaceKeyButton({ licence, licenceRef, ticket }: LicenceChangeProps) {
  const { t } = useTranslation("stores");
  const { showToast } = useToast();
  const replaceKey = useReplaceLicenceKey(licenceRef, ticket.customerId);
  const [confirming, setConfirming] = useState(false);

  function start() {
    replaceKey.reset();
    setConfirming(true);
  }

  function replaceNow() {
    replaceKey.mutate(undefined, {
      onSuccess: () => {
        setConfirming(false);
        showToast(t("licence.replaceKey.done"));
      },
    });
  }

  return (
    <>
      <IconButton size="small" label={t("licence.replaceKey.label", { name: licenceName(licence) })} onClick={start}>
        <KeyRound className="size-4" aria-hidden="true" />
      </IconButton>
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={replaceNow}
        title={t("licence.replaceKey.title")}
        body={<DialogBody ticket={ticket}>{t("licence.replaceKey.body", { ending: licence.keyEnding })}</DialogBody>}
        confirmLabel={t("licence.replaceKey.action")}
        danger
        loading={replaceKey.isPending}
        error={errorMessage(replaceKey.error, t("licence.changeFailed"))}
      />
    </>
  );
}

// ---------- Extending ----------

type ExtensionChoice = "week" | "month" | "year" | "custom";
const EXTENSION_CHOICES: ExtensionChoice[] = ["week", "month", "year", "custom"];

interface ExtendLicenceButtonProps extends LicenceChangeProps {
  /** The licence's expiry date; one that never expires has no button. */
  expiresAt: string;
}

export function ExtendLicenceButton(props: ExtendLicenceButtonProps) {
  const { t } = useTranslation("stores");
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton size="small" label={t("licence.extend.label", { name: licenceName(props.licence) })} onClick={() => setOpen(true)}>
        <CalendarPlus className="size-4" aria-hidden="true" />
      </IconButton>
      {open ? <ExtendLicenceModal {...props} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function ExtendLicenceModal({ licence, licenceRef, ticket, expiresAt, onClose }: ExtendLicenceButtonProps & { onClose: () => void }) {
  const { t } = useTranslation("stores");
  const { showToast } = useToast();
  const extend = useExtendLicence(licenceRef, ticket.customerId);
  // Kept from when the dialog opened, so the dates offered don't move while it is open.
  const [start] = useState(() => extensionStart(expiresAt, new Date()));
  const [choice, setChoice] = useState<ExtensionChoice>("week");
  const [pickedDay, setPickedDay] = useState("");
  const [dayError, setDayError] = useState<string | null>(null);

  const firstDay = toDay(daysAfter(start, 1));
  const lastDay = toDay(latestExtension(start));

  const options = EXTENSION_CHOICES.map((value) => {
    const date = extensionDate(value, start);
    const description = date === null ? undefined : t("licence.extend.until", { date: formatDate(date.toISOString()) });
    return { value, label: t(`licence.extend.choices.${value}`), description };
  });

  function submit() {
    let newExpiry = extensionDate(choice, start);
    if (newExpiry === null) {
      if (pickedDay < firstDay || pickedDay > lastDay) {
        setDayError(t("licence.extend.dayInvalid", { first: formatDate(firstDay), last: formatDate(lastDay) }));
        return;
      }
      newExpiry = onDay(pickedDay, start);
    }
    extend.mutate(newExpiry.toISOString(), {
      onSuccess: () => {
        onClose();
        showToast(t("licence.extend.done"));
      },
    });
  }

  const saveError = errorMessage(extend.error, t("licence.changeFailed"));
  return (
    <Modal
      open
      onClose={onClose}
      title={t("licence.extend.title")}
      description={t("licence.extend.body", { name: licenceName(licence) })}
      footer={
        <>
          <Button onClick={onClose}>{t("common:actions.cancel")}</Button>
          <Button variant="primary" onClick={submit} loading={extend.isPending}>
            {t("licence.extend.action")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <UnconfirmedEmailWarning ticket={ticket} />
        <ChoiceGroup label={t("licence.extend.by")} value={choice} options={options} onChange={setChoice} />
        {choice === "custom" ? (
          <TextInput
            type="date"
            label={t("licence.extend.day")}
            required
            min={firstDay}
            max={lastDay}
            value={pickedDay}
            error={dayError}
            onChange={(event) => {
              setPickedDay(event.target.value);
              setDayError(null);
            }}
          />
        ) : null}
        {saveError ? <InlineMessage tone="error">{saveError}</InlineMessage> : null}
      </div>
    </Modal>
  );
}

/** Null for a date the agent picks. */
function extensionDate(choice: ExtensionChoice, start: Date): Date | null {
  switch (choice) {
    case "week":
      return daysAfter(start, 7);
    case "month":
      return daysAfter(start, 30);
    case "year":
      return latestExtension(start);
    case "custom":
      return null;
  }
}

function daysAfter(start: Date, days: number): Date {
  const date = new Date(start);
  date.setDate(date.getDate() + days);
  return date;
}

/** "2027-01-15", in the agent's time zone, as a date field has it. */
function toDay(date: Date): string {
  return toDateTimeLocal(date).slice(0, 10);
}

/** The picked day, at the time of day the licence already ends. */
function onDay(day: string, start: Date): Date {
  const [year, month, dayOfMonth] = day.split("-").map(Number);
  const date = new Date(start);
  date.setFullYear(year, month - 1, dayOfMonth);
  return date;
}
