import type { FluentCartSettings, StoreConnectionTest, StorePurchases } from "../../../shared/types";
import type { ApiClient } from "../client";
import { requestJson } from "./request";

/** Stores: a customer's purchases, and Settings → FluentCart. */
export const storesApi: Pick<
  ApiClient,
  "getCustomerPurchases" | "getFluentCartSettings" | "saveFluentCartSettings" | "testFluentCartConnection" | "disconnectFluentCart"
> = {
  getCustomerPurchases: (customerId, refresh) => {
    let query = "";
    if (refresh) {
      query = "?refresh=1";
    }
    return requestJson<StorePurchases[]>("GET", `/customers/${encodeURIComponent(customerId)}/purchases${query}`);
  },
  getFluentCartSettings: () => requestJson<FluentCartSettings>("GET", "/settings/fluentcart"),
  saveFluentCartSettings: (input) => requestJson<FluentCartSettings>("PUT", "/settings/fluentcart", input),
  testFluentCartConnection: () => requestJson<StoreConnectionTest>("POST", "/settings/fluentcart/test"),
  disconnectFluentCart: () => requestJson<void>("DELETE", "/settings/fluentcart"),
};
