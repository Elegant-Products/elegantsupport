import type { InboundEmailSetup, OutboxEmail, SenderDomain } from "../../../shared/types";
import type { ApiClient } from "../client";
import { requestJson } from "./request";

/** Email set-up: the inbound domain, the support addresses' DNS records, and the dev outbox. */
export const emailApi: Pick<ApiClient, "getInboundEmailSetup" | "getSenderDomain" | "verifySenderDomain" | "listOutbox"> = {
  getInboundEmailSetup: () => requestJson<InboundEmailSetup>("GET", "/mailboxes/inbound-setup"),
  getSenderDomain: (mailboxId) => requestJson<SenderDomain | null>("GET", `/mailboxes/${encodeURIComponent(mailboxId)}/sender-domain`),
  verifySenderDomain: (mailboxId) => requestJson<SenderDomain>("POST", `/mailboxes/${encodeURIComponent(mailboxId)}/sender-domain/verify`),
  listOutbox: () => requestJson<OutboxEmail[]>("GET", "/dev/outbox"),
};
