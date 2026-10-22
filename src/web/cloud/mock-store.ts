import type { CustomDomain, DataRegion } from "../../shared/types";
import { ApiError } from "../api/client";
import { billingFixture, completedHelpScoutImport, integrationsFixture, membershipsFixture } from "./mock-fixtures";

/** The cloud mock's in-memory data. Custom roles live with the open app's roles, in its mock store. */

export const store = {
  billing: structuredClone(billingFixture),
  integrations: structuredClone(integrationsFixture),
  imports: [completedHelpScoutImport],
  region: "eu" as DataRegion,
  domain: { hostname: null, status: "not_set", cnameTarget: "help.elegantsupport.ai" } as CustomDomain,
  domainPolls: 0,
  memberships: structuredClone(membershipsFixture),
  /** The demo account already used its trial on Lumen Plugins. */
  trialUsedOn: "Lumen Plugins" as string | null,
};

export function notFound(what: string): never {
  throw new ApiError(`This ${what} doesn't exist or was removed.`, 404);
}
