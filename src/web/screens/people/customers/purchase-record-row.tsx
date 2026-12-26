import type { ReactNode } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { storeRecordUrl, type StoreRecordKind } from "../../../../shared/stores";
import type { StoreConnectorId } from "../../../../shared/types";
import { Badge, type BadgeTone } from "../../../components/badges";

/** The store a card is about: its connector, the address of its admin, and whether the team may change licences there. */
export interface StoreAdmin {
  connector: StoreConnectorId;
  adminUrl: string;
  licenceActions: boolean;
}

interface PurchaseRecordRowProps {
  admin: StoreAdmin;
  kind: StoreRecordKind;
  id: string;
  name: string;
  /** A quiet second line, like an order's date and amount. */
  detail?: string;
  status: string;
  tone: BadgeTone;
}

/** A licence, subscription or order: its name opens it in the store's admin in a new tab, and a long name wraps beside its status. */
export function PurchaseRecordRow({ admin, kind, id, name, detail, status, tone }: PurchaseRecordRowProps) {
  const { t } = useTranslation("stores");
  return (
    <div className="flex min-h-10 items-start gap-3 px-2.5 py-2">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-[13px]">
        <StoreRecordLink admin={admin} kind={kind} id={id} label={t(`card.openInStore.${admin.connector}`, { name })}>
          {name}
        </StoreRecordLink>
        {detail ? <span className="text-muted">{detail}</span> : null}
      </div>
      <Badge tone={tone}>{statusLabel(status, t)}</Badge>
    </div>
  );
}

interface StoreRecordLinkProps {
  admin: StoreAdmin;
  kind: StoreRecordKind;
  id: string;
  /** What a screen reader says, when the text alone doesn't say where the link goes. */
  label?: string;
  children: ReactNode;
}

export function StoreRecordLink({ admin, kind, id, label, children }: StoreRecordLinkProps) {
  return (
    <a
      href={storeRecordUrl(admin.connector, admin.adminUrl, kind, id)}
      target="_blank"
      rel="noreferrer noopener"
      aria-label={label}
      title={label}
      className="self-start text-[13px] font-medium break-words text-brand-ink hover:underline"
    >
      {children}
    </a>
  );
}

/** The store's own word for a status, in the reader's language when it is one we know ("active", "completed"…). */
function statusLabel(status: string, t: TFunction): string {
  return t(`stores:card.statuses.${status}`, { defaultValue: status });
}
