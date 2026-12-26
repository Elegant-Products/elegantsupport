import type {
  FluentCartApproval,
  FluentCartSettings,
  StoreConnectionTest,
  StoreLicenceKey,
  StoreLicenceSite,
  StorePurchases,
  TicketLicenceRef,
} from "../../../shared/types";
import type { ApiClient } from "../client";
import { requestJson } from "./request";

function licencePath(ref: TicketLicenceRef): string {
  return `/tickets/${encodeURIComponent(ref.ticketId)}/stores/${ref.connector}/licences/${encodeURIComponent(ref.licenceId)}`;
}

/** Stores: a customer's purchases, their licences from a ticket, and Settings → FluentCart. */
export const storesApi: Pick<
  ApiClient,
  | "getCustomerPurchases"
  | "getLicenceSites"
  | "copyLicenceKey"
  | "removeLicenceSite"
  | "extendLicence"
  | "replaceLicenceKey"
  | "saveLicenceActions"
  | "getFluentCartSettings"
  | "saveFluentCartSettings"
  | "startFluentCartApproval"
  | "testFluentCartConnection"
  | "disconnectFluentCart"
> = {
  getCustomerPurchases: (customerId, refresh) => {
    let query = "";
    if (refresh) {
      query = "?refresh=1";
    }
    return requestJson<StorePurchases[]>("GET", `/customers/${encodeURIComponent(customerId)}/purchases${query}`);
  },
  getLicenceSites: (ref) => requestJson<StoreLicenceSite[]>("GET", `${licencePath(ref)}/sites`),
  copyLicenceKey: (ref) => requestJson<StoreLicenceKey>("POST", `${licencePath(ref)}/copy-key`),
  removeLicenceSite: (ref, siteId) => requestJson<void>("POST", `${licencePath(ref)}/remove-site`, { siteId }),
  extendLicence: (ref, expiresAt) => requestJson<void>("POST", `${licencePath(ref)}/extend`, { expiresAt }),
  replaceLicenceKey: (ref) => requestJson<void>("POST", `${licencePath(ref)}/new-key`),
  saveLicenceActions: (allowed) => requestJson<FluentCartSettings>("PUT", "/settings/fluentcart/licence-actions", { allowed }),
  getFluentCartSettings: () => requestJson<FluentCartSettings>("GET", "/settings/fluentcart"),
  saveFluentCartSettings: (input) => requestJson<FluentCartSettings>("PUT", "/settings/fluentcart", input),
  startFluentCartApproval: (storeUrl) => requestJson<FluentCartApproval>("POST", "/settings/fluentcart/start", { storeUrl }),
  testFluentCartConnection: () => requestJson<StoreConnectionTest>("POST", "/settings/fluentcart/test"),
  disconnectFluentCart: () => requestJson<void>("DELETE", "/settings/fluentcart"),
};
