import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import { useSetupChecklist } from "../api/queries";
import { PageFrame } from "../components/layout";
import { SetupChecklistCard } from "./setup-checklist-card";

/** /setup: the checklist on its own page, where the sidebar ring and the account menu lead. Hiding it goes back to the inbox. */
export function SetupPage() {
  const navigate = useNavigate();
  return (
    <PageFrame width="narrow">
      <SetupChecklistCard onHidden={() => navigate("/inbox")} />
    </PageFrame>
  );
}

/**
 * Where no conversation is open in the inbox: the checklist while the agent
 * hasn't hidden it, otherwise `placeholder` (the usual "pick a conversation").
 * Until it's known whether the checklist is hidden, the pane stays empty,
 * so neither one flashes up and swaps for the other.
 */
export function InboxSetupChecklist({ placeholder }: { placeholder: ReactNode }) {
  const checklist = useSetupChecklist();

  if (checklist.isPending) {
    return null;
  }
  if (!checklist.data || checklist.data.dismissed) {
    return placeholder;
  }
  return (
    <div className="max-h-full w-full max-w-xl overflow-y-auto p-6">
      <SetupChecklistCard />
    </div>
  );
}
