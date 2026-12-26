import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { CANCELLED_PARAM, withAnswer } from "../../../shared/site-connection";
import type { Id, SiteConnectionRequest, SiteConnectionWorkspace } from "../../../shared/types";
import { useAllowSiteConnection, useSiteConnection } from "../../api/queries";
import { Button } from "../../components/button";
import { Callout } from "../../components/callout";
import { ChoiceGroup } from "../../components/choice-group";
import { PropertyList, PropertyTextRow } from "../../components/property-list";
import { InlineMessage, SectionError, SkeletonRows } from "../../components/states";
import { errorMessage } from "../../lib/validation";
import { AuthCard } from "./auth-card";
import { InvalidRequestCard, isRefused, ReturningCard } from "./connect-cards";

/**
 * /connect-site: the WordPress plugin's Connect button sends the browser here with the
 * address to return to. The person sees which site is asking, picks a workspace when they
 * have several, and clicks Allow or Cancel; either way the browser goes back to WordPress.
 * A signed-out person signs in first and comes back.
 */
export function ConnectSitePage() {
  const { t } = useTranslation("connectSite");
  const [query] = useSearchParams();
  const returnUrl = query.get("return_url") ?? "";

  if (returnUrl === "") {
    return <InvalidRequestCard title={t("invalidTitle")} message={t("noRequest")} />;
  }
  return <SiteConnectionLoader returnUrl={returnUrl} />;
}

function SiteConnectionLoader({ returnUrl }: { returnUrl: string }) {
  const { t } = useTranslation("connectSite");
  const connection = useSiteConnection(returnUrl);

  if (connection.isPending) {
    return (
      <AuthCard title={t("loadingTitle")} description={t("checking")}>
        <SkeletonRows rows={3} />
      </AuthCard>
    );
  }
  if (connection.isError) {
    if (isRefused(connection.error)) {
      return <InvalidRequestCard title={t("invalidTitle")} message={connection.error.message} />;
    }
    return (
      <AuthCard title={t("loadingTitle")} description={t("notChecked")}>
        <SectionError what={t("what")} onRetry={() => void connection.refetch()} retrying={connection.isFetching} />
      </AuthCard>
    );
  }
  if (connection.data.workspaces.length === 0) {
    return <InvalidRequestCard title={t("invalidTitle")} message={t("noWorkspace")} />;
  }
  return <SiteConnectionCard connection={connection.data} returnUrl={returnUrl} />;
}

/** The workspace they're in, or the first one when they can't manage settings there. */
function workspaceChosenAtFirst(workspaces: SiteConnectionWorkspace[]): Id {
  const current = workspaces.find((workspace) => workspace.isCurrent);
  return (current ?? workspaces[0]).id;
}

function SiteConnectionCard({ connection, returnUrl }: { connection: SiteConnectionRequest; returnUrl: string }) {
  const { t } = useTranslation("connectSite");
  const { site, workspaces } = connection;
  const [workspaceId, setWorkspaceId] = useState(() => workspaceChosenAtFirst(workspaces));
  const [cancelled, setCancelled] = useState(false);
  const allow = useAllowSiteConnection();

  if (allow.data) {
    return <ReturningCard title={t("returningTitle", { site })} message={t("returningAllowed")} redirectTo={allow.data.redirectTo} />;
  }
  if (cancelled) {
    return <ReturningCard title={t("returningTitle", { site })} message={t("returningCancelled")} redirectTo={withAnswer(returnUrl, CANCELLED_PARAM, "1")} />;
  }

  const chosen = workspaces.find((workspace) => workspace.id === workspaceId);
  const failure = errorMessage(allow.error, t("failed"));

  return (
    <AuthCard title={t("title", { site })} description={t("description")}>
      {workspaces.length > 1 ? (
        <ChoiceGroup
          label={t("workspaceChoice")}
          value={workspaceId}
          options={workspaces.map((workspace) => ({ value: workspace.id, label: workspace.name }))}
          onChange={setWorkspaceId}
        />
      ) : (
        <div className="rounded-control border border-line">
          <PropertyList>
            <PropertyTextRow label={t("site")} value={<span className="break-all">{site}</span>} />
            <PropertyTextRow label={t("workspace")} value={workspaces[0].name} />
          </PropertyList>
        </div>
      )}
      {chosen && !chosen.widgetEnabled ? (
        <Callout tone="warn" title={t("widgetOff")}>
          {t("widgetOffBody")}
        </Callout>
      ) : null}
      {failure ? <InlineMessage tone="error">{failure}</InlineMessage> : null}
      <div className="flex flex-col gap-2">
        <Button variant="primary" className="w-full" loading={allow.isPending} onClick={() => allow.mutate({ returnUrl, workspaceId })}>
          {t("allow")}
        </Button>
        <Button variant="secondary" className="w-full" disabled={allow.isPending} onClick={() => setCancelled(true)}>
          {t("cancel")}
        </Button>
      </div>
      <p className="text-center text-[13px] text-muted">{t("afterAllow")}</p>
    </AuthCard>
  );
}
