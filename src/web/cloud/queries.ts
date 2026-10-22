import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import type { BillingAddOn, ImportJob, ImportSource } from "../../shared/types";
import { keys, useApiMutation } from "../api/queries";
import { helpCentreKeys } from "../help-centre/queries";
import type { CloudApiClient, ImportCredentials, ReportRange } from "./api";
import { createCloudMockApi } from "./mock";

/**
 * Every cloud screen reads and writes data through these hooks, the same way
 * the open app does in src/web/api/queries.ts. The Worker-backed client
 * replaces the mock on the next line when the backend is built.
 */
const cloudApi: CloudApiClient = createCloudMockApi();

const cloudKeys = {
  billing: ["cloud", "billing"] as QueryKey,
  importJobs: ["cloud", "import-jobs"] as QueryKey,
  integrations: ["cloud", "integrations"] as QueryKey,
  dataRegion: ["cloud", "data-region"] as QueryKey,
  customDomain: ["cloud", "custom-domain"] as QueryKey,
  report: (rangeDays: ReportRange) => ["cloud", "report", rangeDays] as QueryKey,
  workspaces: ["cloud", "workspaces"] as QueryKey,
  trialEligibility: ["cloud", "trial-eligibility"] as QueryKey,
};

const IMPORT_POLL_MS = 1500;
const DOMAIN_POLL_MS = 3000;

// ---------- Reads ----------

export const useBilling = () => useQuery({ queryKey: cloudKeys.billing, queryFn: cloudApi.getBilling });
export const useIntegrations = () => useQuery({ queryKey: cloudKeys.integrations, queryFn: cloudApi.listIntegrations });
export const useDataRegion = () => useQuery({ queryKey: cloudKeys.dataRegion, queryFn: cloudApi.getDataRegion });
export const useWorkspaces = () => useQuery({ queryKey: cloudKeys.workspaces, queryFn: cloudApi.listWorkspaces });
export const useTrialEligibility = () => useQuery({ queryKey: cloudKeys.trialEligibility, queryFn: cloudApi.getTrialEligibility });

/** For the setup checklist: a plan is chosen once the workspace is past its free trial. */
export function usePlanChosen() {
  return useQuery({ queryKey: cloudKeys.billing, queryFn: cloudApi.getBilling, select: (billing) => billing.status !== "trialing" });
}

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
  const queryClient = useQueryClient();
  const domain = useQuery({
    queryKey: cloudKeys.customDomain,
    queryFn: cloudApi.getCustomDomain,
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      const isWaiting = status === "pending_dns" || status === "issuing_certificate";
      return isWaiting ? DOMAIN_POLL_MS : false;
    },
  });

  // A domain going live becomes the help centre's address, shown in Settings → Help centre.
  const status = domain.data?.status;
  useEffect(() => {
    if (status === "active") {
      void queryClient.invalidateQueries({ queryKey: helpCentreKeys.settings });
    }
  }, [status, queryClient]);

  return domain;
}

// ---------- Writes ----------

export const useSetAddOn = () =>
  useApiMutation((input: { addOnId: BillingAddOn["id"]; active: boolean }) => cloudApi.setAddOn(input.addOnId, input.active), [cloudKeys.billing]);

export const useStartImport = () =>
  useApiMutation(
    (input: { source: ImportSource; credentials: ImportCredentials }) => cloudApi.startImport(input.source, input.credentials),
    [cloudKeys.importJobs],
  );

export const useConnectIntegration = () => useApiMutation(cloudApi.connectIntegration, [cloudKeys.integrations]);
export const useDisconnectIntegration = () => useApiMutation(cloudApi.disconnectIntegration, [cloudKeys.integrations]);

export const useSetCustomDomain = () => useApiMutation(cloudApi.setCustomDomain, [cloudKeys.customDomain]);
export const useRemoveCustomDomain = () => useApiMutation(() => cloudApi.removeCustomDomain(), [cloudKeys.customDomain, helpCentreKeys.settings]);

export const useSignUp = () => useMutation({ mutationFn: cloudApi.signUp });

export const useCreateWorkspace = () => useApiMutation(cloudApi.createWorkspace, [cloudKeys.workspaces, cloudKeys.trialEligibility]);
export const useSwitchWorkspace = () => useApiMutation(cloudApi.switchWorkspace, [cloudKeys.workspaces]);

// Custom roles are listed by the open app's useRoles(), so that list refreshes.
export const useSaveCustomRole = () => useApiMutation(cloudApi.saveCustomRole, [keys.roles]);
