import type { Billing, BillingAddOn, CustomDomain, DataRegion, ImportJob, ImportSource, Integration, ReportSummary } from "../../shared/types";

/**
 * Everything the cloud screens can ask the backend. Same idea as ApiClient in
 * src/web/api/client.ts: screens use the hooks in queries.ts, which call this
 * interface. Today cloud/mock.ts implements it; the Worker-backed client will
 * implement the same interface later.
 */
export interface CloudApiClient {
  // Billing
  getBilling(): Promise<Billing>;
  setAddOn(addOnId: BillingAddOn["id"], active: boolean): Promise<BillingAddOn>;

  // Import from another helpdesk
  /** Each call also moves any running import forward, which is how the mock shows progress. */
  listImportJobs(): Promise<ImportJob[]>;
  startImport(source: ImportSource, credentials: ImportCredentials): Promise<ImportJob>;

  // Integrations
  listIntegrations(): Promise<Integration[]>;
  connectIntegration(integrationId: Integration["id"]): Promise<Integration>;
  disconnectIntegration(integrationId: Integration["id"]): Promise<Integration>;

  // Data region and help centre domain
  getDataRegion(): Promise<DataRegion>;
  getCustomDomain(): Promise<CustomDomain>;
  setCustomDomain(hostname: string): Promise<CustomDomain>;
  removeCustomDomain(): Promise<CustomDomain>;

  // Reports
  getReportSummary(rangeDays: ReportRange): Promise<ReportSummary>;

  // Sign-up
  signUp(input: SignUpInput): Promise<void>;
}

export type ReportRange = 7 | 30 | 90;

export interface ImportCredentials {
  /** Freshdesk and Zendesk need the account's subdomain or address. */
  subdomainOrUrl?: string;
  apiKey: string;
}

export interface SignUpInput {
  name: string;
  email: string;
  password: string;
  workspaceName: string;
  region: DataRegion;
}
