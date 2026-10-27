import type { InboundEmailSetup, Mailbox, OutboxEmail, SenderDomain } from "../../../shared/types";
import type { ApiClient } from "../client";
import { requestJson } from "./request";

/** Email set-up: the inbound domain, confirming support addresses, their DNS records, and the dev outbox. */
export const emailApi: Pick<ApiClient, "getInboundEmailSetup" | "resendMailboxConfirmation" | "getSenderDomain" | "verifySenderDomain" | "listOutbox"> = {
  getInboundEmailSetup: () => requestJson<InboundEmailSetup>("GET", "/mailboxes/inbound-setup"),
  resendMailboxConfirmation: (mailboxId) => requestJson<Mailbox>("POST", `/mailboxes/${encodeURIComponent(mailboxId)}/confirmation`),
  getSenderDomain: (mailboxId) => requestJson<SenderDomain | null>("GET", `/mailboxes/${encodeURIComponent(mailboxId)}/sender-domain`),
  verifySenderDomain: (mailboxId) => requestJson<SenderDomain>("POST", `/mailboxes/${encodeURIComponent(mailboxId)}/sender-domain/verify`),
  listOutbox: () => requestJson<OutboxEmail[]>("GET", "/dev/outbox"),
};
