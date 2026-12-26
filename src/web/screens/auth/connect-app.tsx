import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import type { Id, McpConsentDecision, McpConsentRequest, McpConsentWorkspace } from "../../../shared/types";
import { ApiError } from "../../api/client";
import { useAllowMcpConsent, useCurrentAgent, useDenyMcpConsent, useMcpConsent } from "../../api/queries";
import { Button, ButtonLink } from "../../components/button";
import { Callout } from "../../components/callout";
import { PropertyList, PropertyTextRow } from "../../components/property-list";
import { InlineMessage, SectionError, SkeletonRows } from "../../components/states";
import { Checkbox } from "../../components/toggles";
import { toggleId } from "../../lib/toggle-id";
import { errorMessage } from "../../lib/validation";
import { roleLabel } from "../people/staff/roles";
import { AuthCard } from "./auth-card";

/**
 * /connect: an app (Claude, ChatGPT, Codex…) asks to connect to the MCP server. The
 * app's sign-in sends the browser here, through /oauth/authorize, with its request in
 * the query. The agent sees what the server checked about the app, ticks the workspaces
 * it may use when they have several, and clicks Allow or Cancel; either way the browser goes back to the app. This page sits outside the app
 * frame, and a signed-out agent signs in first and comes back.
 */
export function ConnectAppPage() {
  const { t } = useTranslation("connect");
  const request = useLocation().search.slice(1);

  if (request === "") {
    return <InvalidRequestCard message={t("noRequest")} />;
  }
  return <ConsentLoader request={request} />;
}

/** The server refused the request itself (an unknown app, a bad return address, an expired page), as opposed to failing to answer. */
function isRefused(error: unknown): boolean {
  return error instanceof ApiError && error.status === 400;
}

function ConsentLoader({ request }: { request: string }) {
  const { t } = useTranslation("connect");
  const consent = useMcpConsent(request);

  if (consent.isPending) {
    return (
      <AuthCard title={t("loadingTitle")} description={t("checking")}>
        <SkeletonRows rows={3} />
      </AuthCard>
    );
  }
  if (consent.isError) {
    if (isRefused(consent.error)) {
      return <InvalidRequestCard message={consent.error.message} />;
    }
    return (
      <AuthCard title={t("loadingTitle")} description={t("notChecked")}>
        <SectionError what={t("what")} onRetry={() => void consent.refetch()} retrying={consent.isFetching} />
      </AuthCard>
    );
  }
  return <ConsentCard consent={consent.data} />;
}

function idsTickedAtFirst(workspaces: McpConsentWorkspace[]): Id[] {
  const ids: Id[] = [];
  for (const workspace of workspaces) {
    if (workspace.selected) {
      ids.push(workspace.id);
    }
  }
  return ids;
}

function ConsentCard({ consent }: { consent: McpConsentRequest }) {
  const { t } = useTranslation("connect");
  const [workspaceIds, setWorkspaceIds] = useState(() => idsTickedAtFirst(consent.workspaces));
  const allow = useAllowMcpConsent();
  const deny = useDenyMcpConsent();
  const deciding = allow.isPending || deny.isPending;
  const app = consent.clientName;

  if (allow.data) {
    return <ReturningCard app={app} decision={allow.data} message={t("returningAllowed", { app })} />;
  }
  if (deny.data) {
    return <ReturningCard app={app} decision={deny.data} message={t("returningCancelled")} />;
  }

  // A page that expired or was used already can't be decided again; anything else can be tried again.
  const failure = allow.error ?? deny.error;
  if (isRefused(failure)) {
    return <InvalidRequestCard message={errorMessage(failure, t("failed")) ?? t("failed")} />;
  }

  const hasSeveralWorkspaces = consent.workspaces.length > 1;
  let description = t("description", { app, workspace: consent.workspaces[0].name });
  if (hasSeveralWorkspaces) {
    description = t("descriptionSeveral", { app });
  }

  return (
    <AuthCard title={t("title", { app })} description={description}>
      <ConsentFacts consent={consent} />
      {hasSeveralWorkspaces ? (
        <WorkspaceChoice workspaces={consent.workspaces} selectedIds={workspaceIds} disabled={deciding} onChange={setWorkspaceIds} />
      ) : null}
      {consent.redirectIsLoopback ? (
        <Callout tone="warn" title={t("localApp")}>
          {t("localAppBody")}
        </Callout>
      ) : null}
      {failure ? <InlineMessage tone="error">{errorMessage(failure, t("failed"))}</InlineMessage> : null}
      <div className="flex flex-col gap-2">
        <Button
          variant="primary"
          className="w-full"
          loading={allow.isPending}
          disabled={deciding || workspaceIds.length === 0}
          onClick={() => allow.mutate({ handle: consent.handle, workspaceIds })}
        >
          {t("allow")}
        </Button>
        <Button variant="secondary" className="w-full" loading={deny.isPending} disabled={deciding} onClick={() => deny.mutate(consent.handle)}>
          {t("cancel")}
        </Button>
      </div>
      <p className="text-center text-[13px] text-muted">{t("afterAllow")}</p>
    </AuthCard>
  );
}

/** What the server checked about the app, and who it would act as. Every value came from the server, never from the address bar. */
function ConsentFacts({ consent }: { consent: McpConsentRequest }) {
  const { t } = useTranslation("connect");
  const me = useCurrentAgent();

  let origin = t("unverified");
  if (consent.clientDomain) {
    origin = t("verified", { domain: consent.clientDomain });
  }

  return (
    <div className="rounded-control border border-line">
      <PropertyList>
        <PropertyTextRow
          label={t("app")}
          value={
            <span className="flex flex-col items-end text-right">
              <span className="font-medium text-ink">{consent.clientName}</span>
              <span className="text-[13px] text-muted">{origin}</span>
            </span>
          }
        />
        <PropertyTextRow label={t("returnsTo")} value={<span className="font-mono text-[13px] break-all">{consent.redirectHost}</span>} />
        <PropertyTextRow label={t("actsAs")} value={me.data?.name ?? ""} />
        {consent.workspaces.length === 1 ? <PropertyTextRow label={t("workspace")} value={consent.workspaces[0].name} /> : null}
      </PropertyList>
    </div>
  );
}

interface WorkspaceChoiceProps {
  workspaces: McpConsentWorkspace[];
  selectedIds: Id[];
  disabled: boolean;
  onChange: (selectedIds: Id[]) => void;
}

/** Which of the person's workspaces the app may use. At least one, or Allow stays off. */
function WorkspaceChoice({ workspaces, selectedIds, disabled, onChange }: WorkspaceChoiceProps) {
  const { t } = useTranslation("connect");
  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-2 text-[13px] font-medium text-ink">{t("workspaces")}</legend>
      {workspaces.map((workspace) => (
        <Checkbox
          key={workspace.id}
          checked={selectedIds.includes(workspace.id)}
          disabled={disabled}
          onChange={(checked) => onChange(toggleId(selectedIds, workspace.id, checked))}
          label={workspace.name}
          description={roleLabel(workspace.role, t)}
        />
      ))}
      {selectedIds.length === 0 ? <p className="text-[13px] text-muted">{t("workspacesNone")}</p> : null}
    </fieldset>
  );
}

/** After Allow or Cancel: off to the app, with a line in case the browser stays. */
function ReturningCard({ app, decision, message }: { app: string; decision: McpConsentDecision; message: string }) {
  const { t } = useTranslation("connect");
  const navigate = useNavigate();

  useEffect(() => {
    const target = new URL(decision.redirectTo, window.location.origin);
    // An app's address is another site, or a port on this computer. One on this site
    // (the demo's, which returns to Settings) opens in place, so the demo keeps its data.
    if (target.origin === window.location.origin) {
      navigate(`${target.pathname}${target.search}`);
      return;
    }
    window.location.assign(target.toString());
  }, [decision.redirectTo, navigate]);

  return (
    <AuthCard title={t("returningTitle", { app })} description={message}>
      <SkeletonRows rows={1} />
    </AuthCard>
  );
}

function InvalidRequestCard({ message }: { message: string }) {
  const { t } = useTranslation("connect");
  return (
    <AuthCard title={t("invalidTitle")} description={message}>
      <ButtonLink to="/inbox/unassigned" variant="secondary" className="w-full">
        {t("backToInbox")}
      </ButtonLink>
    </AuthCard>
  );
}
