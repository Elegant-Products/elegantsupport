import type {
  Billing,
  BuiltInRoleId,
  BillingAddOn,
  CustomDomain,
  DataRegion,
  Id,
  ImportJob,
  ImportSource,
  Integration,
  Permission,
  ReportSummary,
  Role,
} from "../../shared/types";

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

  // Workspaces (one account can belong to several; self-hosted installs have exactly one)
  listWorkspaces(): Promise<WorkspaceMembership[]>;
  /** Only an account's first workspace gets a free trial. */
  getTrialEligibility(): Promise<TrialEligibility>;
  createWorkspace(input: CreateWorkspaceInput): Promise<WorkspaceMembership>;
  switchWorkspace(workspaceId: string): Promise<WorkspaceMembership>;

  // Custom roles. They're listed with Owner, Admin and Agent by the open app's listRoles(),
  // and given to people with its updateAgentRole(), like any other role.
  /** Creates a role, or updates it when `id` is given. Built-in roles can't be changed. */
  saveCustomRole(input: CustomRoleInput): Promise<Role>;
  /** Refuses with 409 while anyone has the role. */
  deleteCustomRole(roleId: Id): Promise<void>;
}

export interface CustomRoleInput {
  id?: Id;
  name: string;
  /** Optional; an empty string when there's none. */
  description: string;
  permissions: Permission[];
}

export interface WorkspaceMembership {
  workspaceId: string;
  name: string;
  role: BuiltInRoleId;
  region: DataRegion;
  billingStatus: Billing["status"];
  /** The workspace the dashboard is showing. */
  current: boolean;
}

interface TrialEligibility {
  eligible: boolean;
  /** The workspace that used the account's trial, when it has been used. */
  usedOn: string | null;
}

export interface CreateWorkspaceInput {
  name: string;
  region: DataRegion;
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
