import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { readApprovalAnswer, type ApprovalAnswer } from "../../../shared/fluentcart-approval";
import type { Workspace } from "../../../shared/types";
import { useSaveFluentCartSettings, useWorkspace } from "../../api/queries";
import { ButtonLink } from "../../components/button";
import { InlineMessage, SectionError, SkeletonRows } from "../../components/states";
import { clearAnswerFromAddress, forgetPendingApproval, readPendingApproval, type PendingApproval } from "../../lib/fluentcart-approval";
import { errorMessage } from "../../lib/validation";
import { AuthCard } from "./auth-card";

const SETTINGS_PATH = "/settings/fluentcart";

/**
 * /connect-fluentcart: where WordPress returns after the store's owner approves or refuses
 * (shared/fluentcart-approval.ts). It takes the password out of the address, saves it in the
 * workspace that asked, and goes on to Settings → FluentCart, which tests the connection.
 */
export function ConnectFluentCartPage() {
  const { t } = useTranslation("stores");
  // Read once, before the address is cleared.
  const [answer] = useState(() => readApprovalAnswer(window.location));
  const [pending] = useState(readPendingApproval);
  const workspace = useWorkspace();

  useEffect(() => clearAnswerFromAddress(answer), [answer]);

  if (pending === null || pending.state !== answer.state) {
    return <NotConnectedCard message={t("fluentCart.approval.notAsked")} />;
  }
  if (answer.rejected) {
    return <NotConnectedCard message={t("fluentCart.approval.rejected")} />;
  }
  if (answer.password === "" || answer.username === "") {
    // Signed out on the way back: signing in returns here, without the password.
    return <NotConnectedCard message={t("fluentCart.approval.notSaved")} />;
  }
  if (workspace.isError) {
    return (
      <AuthCard title={t("fluentCart.approval.savingTitle")} description={t("fluentCart.approval.saving")}>
        <SectionError what={t("fluentCart.what")} onRetry={() => void workspace.refetch()} retrying={workspace.isFetching} />
      </AuthCard>
    );
  }
  if (workspace.isPending) {
    return <SavingCard />;
  }
  return <SaveAnswer answer={answer} pending={pending} workspace={workspace.data} />;
}

function SaveAnswer({ answer, pending, workspace }: { answer: ApprovalAnswer; pending: PendingApproval; workspace: Workspace }) {
  const { t } = useTranslation("stores");
  const navigate = useNavigate();
  const save = useSaveFluentCartSettings();
  const started = useRef(false);
  const isSameWorkspace = workspace.id === pending.workspaceId;

  useEffect(() => {
    if (!isSameWorkspace || started.current) {
      return;
    }
    started.current = true;
    const input = { storeUrl: pending.storeUrl, username: answer.username, applicationPassword: answer.password };
    save
      .mutateAsync(input)
      .then(() => {
        forgetPendingApproval();
        navigate(SETTINGS_PATH, { replace: true, state: { justConnected: true } });
      })
      .catch(() => {
        // save.error shows it below.
      });
  }, [answer, isSameWorkspace, navigate, pending, save]);

  if (!isSameWorkspace) {
    return <NotConnectedCard message={t("fluentCart.approval.otherWorkspace", { workspace: workspace.name })} />;
  }
  if (save.isError) {
    return <NotConnectedCard message={t("fluentCart.approval.notSaved")} error={errorMessage(save.error, t("common:states.saveFailed"))} />;
  }
  return <SavingCard />;
}

function SavingCard() {
  const { t } = useTranslation("stores");
  return (
    <AuthCard title={t("fluentCart.approval.savingTitle")} description={t("fluentCart.approval.saving")}>
      <SkeletonRows rows={1} />
    </AuthCard>
  );
}

function NotConnectedCard({ message, error = null }: { message: string; error?: string | null }) {
  const { t } = useTranslation("stores");
  return (
    <AuthCard title={t("fluentCart.approval.failedTitle")} description={message}>
      {error ? <InlineMessage tone="error">{error}</InlineMessage> : null}
      <ButtonLink to={SETTINGS_PATH} variant="secondary" className="w-full">
        {t("fluentCart.approval.back")}
      </ButtonLink>
    </AuthCard>
  );
}
