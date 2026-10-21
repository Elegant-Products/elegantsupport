import type { CustomDomain, DataRegion } from "../../shared/types";
import { ApiError } from "../api/client";
import {
  billingFixture,
  completedHelpScoutImport,
  customRoleAssignmentsFixture,
  customRolesFixture,
  integrationsFixture,
  membershipsFixture,
} from "./mock-fixtures";

/** The cloud mock's in-memory data. The API (mock.ts) and the custom roles (mock-custom-roles.ts) share it. */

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
  customRoles: structuredClone(customRolesFixture),
  customRoleAssignments: structuredClone(customRoleAssignmentsFixture),
};

export function notFound(what: string): never {
  throw new ApiError(`This ${what} doesn't exist or was removed.`, 404);
}
