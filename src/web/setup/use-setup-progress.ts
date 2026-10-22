import type { UseQueryResult } from "@tanstack/react-query";
import { getSetupSteps, type SetupStep } from "../extensions";

export interface SetupStepState {
  step: SetupStep;
  done: boolean;
}

/** Where every registered step stands, for the checklist card and the sidebar ring. */
export interface SetupProgress {
  /** "ready" once every step's check has answered. */
  status: "pending" | "error" | "ready";
  steps: SetupStepState[];
  doneCount: number;
  total: number;
  allDone: boolean;
  /** Checks again every step that failed. */
  retry: () => void;
  retrying: boolean;
}

function progressStatus(checks: Array<UseQueryResult<boolean>>): SetupProgress["status"] {
  let pending = false;
  for (const check of checks) {
    if (check.isError) {
      return "error";
    }
    if (check.isPending) {
      pending = true;
    }
  }
  if (pending) {
    return "pending";
  }
  return "ready";
}

export function useSetupProgress(): SetupProgress {
  const registered = getSetupSteps();

  // Steps are registered once, when the app starts, and never change, so
  // every render calls the same hooks in the same order.
  const checks: Array<UseQueryResult<boolean>> = [];
  for (const step of registered) {
    checks.push(step.useDone());
  }

  const steps: SetupStepState[] = [];
  let doneCount = 0;
  let retrying = false;
  for (let index = 0; index < registered.length; index += 1) {
    const check = checks[index];
    const done = check.data === true;
    steps.push({ step: registered[index], done });
    if (done) {
      doneCount += 1;
    }
    if (check.isError && check.isFetching) {
      retrying = true;
    }
  }

  function retry() {
    for (const check of checks) {
      if (check.isError) {
        void check.refetch();
      }
    }
  }

  return {
    status: progressStatus(checks),
    steps,
    doneCount,
    total: registered.length,
    allDone: doneCount === registered.length,
    retry,
    retrying,
  };
}
