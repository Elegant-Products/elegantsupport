import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router";
import type { SiteWorkspace } from "../../../shared/types";
import { usesMockApi } from "../../api";
import { useOpenSiteWorkspace } from "../../api/queries";
import { ButtonLink } from "../../components/button";
import { SectionError, SkeletonRows } from "../../components/states";
import { ExtensionSlot } from "../../extensions";
import { AuthCard } from "./auth-card";
import { InvalidRequestCard } from "./connect-cards";

/**
 * /connect-store: the WordPress plugin's Connect FluentCart button opens this page with the
 * store's address and the website's widget key. It moves to the workspace the website is
 * connected to and goes on to Settings → FluentCart, or says who can help.
 */
export function ConnectStorePage() {
  const { t } = useTranslation("connectStore");
  const [query] = useSearchParams();
  const storeUrl = query.get("store") ?? "";
  const workspaceKey = query.get("workspace_key") ?? "";

  if (storeUrl === "" || workspaceKey === "") {
    return <InvalidRequestCard title={t("invalidTitle")} message={t("noRequest")} />;
  }
  return <WorkspaceOpener storeUrl={storeUrl} workspaceKey={workspaceKey} />;
}

function WorkspaceOpener({ storeUrl, workspaceKey }: { storeUrl: string; workspaceKey: string }) {
  const { t } = useTranslation("connectStore");
  const open = useOpenSiteWorkspace();
  const started = useRef(false);
  const { mutate } = open;

  useEffect(() => {
    if (!started.current) {
      started.current = true;
      mutate(workspaceKey);
    }
  }, [mutate, workspaceKey]);

  if (open.isError) {
    return (
      <AuthCard title={t("openingTitle")} description={t("notOpened")}>
        <SectionError what={t("what")} onRetry={() => mutate(workspaceKey)} retrying={open.isPending} />
      </AuthCard>
    );
  }
  if (open.data === undefined) {
    return <OpeningCard />;
  }
  if (open.data.access === "opened") {
    return <GoToSettings storeUrl={storeUrl} switched={open.data.switched} />;
  }
  return <NoAccessCard workspace={open.data} />;
}

function OpeningCard() {
  const { t } = useTranslation("connectStore");
  return (
    <AuthCard title={t("openingTitle")} description={t("opening")}>
      <SkeletonRows rows={1} />
    </AuthCard>
  );
}

function GoToSettings({ storeUrl, switched }: { storeUrl: string; switched: boolean }) {
  const navigate = useNavigate();

  useEffect(() => {
    const query = new URLSearchParams({ store: storeUrl });
    if (switched) {
      query.set("switched", "1");
    }
    const settingsPage = `/settings/fluentcart?${query}`;
    if (usesMockApi) {
      navigate(settingsPage, { replace: true });
      return;
    }
    // Loads afresh, so nothing on screen is left from the workspace the session was in.
    window.location.replace(settingsPage);
  }, [navigate, storeUrl, switched]);

  return <OpeningCard />;
}

function NoAccessCard({ workspace }: { workspace: SiteWorkspace }) {
  const { t, i18n } = useTranslation("connectStore");
  const owners = new Intl.ListFormat(i18n.language, { type: "disjunction" }).format(workspace.ownerNames);
  const names = { workspace: workspace.workspaceName, owners };

  let title = t("unknownTitle");
  let message = t("unknown");
  if (workspace.access === "removed") {
    title = t("removedTitle", names);
    message = t("removed", names);
  } else if (workspace.access === "noPermission") {
    title = t("noPermissionTitle", names);
    message = t("noPermission", names);
  }

  return (
    <AuthCard title={title} description={message}>
      <ExtensionSlot name="connectStore.noAccess" />
      <ButtonLink to="/inbox/unassigned" variant="secondary" className="w-full">
        {t("connect:backToInbox")}
      </ButtonLink>
    </AuthCard>
  );
}
