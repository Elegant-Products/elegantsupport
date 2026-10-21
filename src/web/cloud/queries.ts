import { useMutation, useQuery, type QueryKey } from "@tanstack/react-query";
import type { AgentRole, BillingAddOn, Id, ImportJob, ImportSource, Integration } from "../../shared/types";
import { api } from "../api";
import { keys, useApiMutation } from "../api/queries";
import type { CloudApiClient, CreateWorkspaceInput, CustomRoleInput, ImportCredentials, ReportRange, SignUpInput } from "./api";
import { createCloudMockApi } from "./mock";

/**
 * Every cloud screen reads and writes data through these hooks, the same way
 * the open app does in src/web/api/queries.ts. The Worker-backed client
 * replaces the mock on the next line when the backend is built.
 */
const cloudApi: CloudApiClient = createCloudMockApi();

export const cloudKeys = {
  billing: ["cloud", "billing"] as QueryKey,
  importJobs: ["cloud", "import-jobs"] as QueryKey,
  integrations: ["cloud", "integrations"] as QueryKey,
  dataRegion: ["cloud", "data-region"] as QueryKey,
  customDomain: ["cloud", "custom-domain"] as QueryKey,
  report: (rangeDays: ReportRange) => ["cloud", "report", rangeDays] as QueryKey,
  workspaces: ["cloud", "workspaces"] as QueryKey,
  trialEligibility: ["cloud", "trial-eligibility"] as QueryKey,
  customRoles: ["cloud", "custom-roles"] as QueryKey,
  customRoleAssignments: ["cloud", "custom-role-assignments"] as QueryKey,
};

const IMPORT_POLL_MS = 1500;
const DOMAIN_POLL_MS = 3000;

// ---------- Reads ----------

export const useBilling = () => useQuery({ queryKey: cloudKeys.billing, queryFn: cloudApi.getBilling });
export const useIntegrations = () => useQuery({ queryKey: cloudKeys.integrations, queryFn: cloudApi.listIntegrations });
export const useDataRegion = () => useQuery({ queryKey: cloudKeys.dataRegion, queryFn: cloudApi.getDataRegion });
export const useWorkspaces = () => useQuery({ queryKey: cloudKeys.workspaces, queryFn: cloudApi.listWorkspaces });
export const useTrialEligibility = () => useQuery({ queryKey: cloudKeys.trialEligibility, queryFn: cloudApi.getTrialEligibility });
export const useCustomRoles = () => useQuery({ queryKey: cloudKeys.customRoles, queryFn: cloudApi.listCustomRoles });
export const useCustomRoleAssignments = () => useQuery({ queryKey: cloudKeys.customRoleAssignments, queryFn: cloudApi.listCustomRoleAssignments });

export function useReportSummary(rangeDays: ReportRange) {
  return useQuery({ queryKey: cloudKeys.report(rangeDays), queryFn: () => cloudApi.getReportSummary(rangeDays) });
}

function hasRunningImport(jobs: ImportJob[] | undefined): boolean {
  if (!jobs) {
    return false;
  }
  return jobs.some((job) => job.status === "running");
}

/** Checks again every 1.5 seconds while an import is running, and stops when none is. */
export function useImportJobs() {
  return useQuery({
    queryKey: cloudKeys.importJobs,
    queryFn: cloudApi.listImportJobs,
    refetchInterval: (query) => (hasRunningImport(query.state.data) ? IMPORT_POLL_MS : false),
  });
}

/** Checks again every 3 seconds while the domain is waiting to go live. */
export function useCustomDomain() {
  return useQuery({
    queryKey: cloudKeys.customDomain,
    queryFn: cloudApi.getCustomDomain,
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      const isWaiting = status === "pending_dns" || status === "issuing_certificate";
      return isWaiting ? DOMAIN_POLL_MS : false;
    },
  });
}

// ---------- Writes ----------

export const useSetAddOn = () =>
  useApiMutation((input: { addOnId: BillingAddOn["id"]; active: boolean }) => cloudApi.setAddOn(input.addOnId, input.active), [cloudKeys.billing]);

export const useStartImport = () =>
  useApiMutation(
    (input: { source: ImportSource; credentials: ImportCredentials }) => cloudApi.startImport(input.source, input.credentials),
    [cloudKeys.importJobs],
  );

export const useConnectIntegration = () =>
  useApiMutation((integrationId: Integration["id"]) => cloudApi.connectIntegration(integrationId), [cloudKeys.integrations]);
export const useDisconnectIntegration = () =>
  useApiMutation((integrationId: Integration["id"]) => cloudApi.disconnectIntegration(integrationId), [cloudKeys.integrations]);

export const useSetCustomDomain = () => useApiMutation((hostname: string) => cloudApi.setCustomDomain(hostname), [cloudKeys.customDomain]);
export const useRemoveCustomDomain = () => useApiMutation(() => cloudApi.removeCustomDomain(), [cloudKeys.customDomain]);

export const useSignUp = () => useMutation({ mutationFn: (input: SignUpInput) => cloudApi.signUp(input) });

export const useCreateWorkspace = () =>
  useApiMutation((input: CreateWorkspaceInput) => cloudApi.createWorkspace(input), [cloudKeys.workspaces, cloudKeys.trialEligibility]);
export const useSwitchWorkspace = () => useApiMutation((workspaceId: string) => cloudApi.switchWorkspace(workspaceId), [cloudKeys.workspaces]);

export const useSaveCustomRole = () => useApiMutation((input: CustomRoleInput) => cloudApi.saveCustomRole(input), [cloudKeys.customRoles]);
export const useDeleteCustomRole = () => useApiMutation((roleId: string) => cloudApi.deleteCustomRole(roleId), [cloudKeys.customRoles]);

/** What the Role dropdown sends: a fixed role ("admin", "agent") or a custom role's id. */
export interface AgentRoleChoice {
  agentId: Id;
  value: string;
}

const ASSIGNABLE_FIXED_ROLES: AgentRole[] = ["admin", "agent"];

function asFixedRole(value: string): AgentRole | null {
  for (const role of ASSIGNABLE_FIXED_ROLES) {
    if (role === value) {
      return role;
    }
  }
  return null;
}

/** A custom role is given on its own; a fixed role is set and any custom role taken away. */
async function chooseAgentRole(choice: AgentRoleChoice): Promise<void> {
  const fixedRole = asFixedRole(choice.value);
  if (fixedRole === null) {
    await cloudApi.setAgentCustomRole(choice.agentId, choice.value);
    return;
  }
  await api.updateAgentRole(choice.agentId, fixedRole);
  await cloudApi.setAgentCustomRole(choice.agentId, null);
}

export const useChooseAgentRole = () => useApiMutation(chooseAgentRole, [keys.agents, cloudKeys.customRoles, cloudKeys.customRoleAssignments]);
