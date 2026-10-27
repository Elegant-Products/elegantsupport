import type { FluentCartSettings, StoreConnectionTest } from "../../../shared/types";
import type { ApiClient } from "../client";
import { requestJson } from "./request";

/** Stores: Settings → FluentCart. */
export const storesApi: Pick<ApiClient, "getFluentCartSettings" | "saveFluentCartSettings" | "testFluentCartConnection" | "disconnectFluentCart"> = {
  getFluentCartSettings: () => requestJson<FluentCartSettings>("GET", "/settings/fluentcart"),
  saveFluentCartSettings: (input) => requestJson<FluentCartSettings>("PUT", "/settings/fluentcart", input),
  testFluentCartConnection: () => requestJson<StoreConnectionTest>("POST", "/settings/fluentcart/test"),
  disconnectFluentCart: () => requestJson<void>("DELETE", "/settings/fluentcart"),
};
