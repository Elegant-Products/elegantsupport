import { useState } from "react";
import { exampleIdentity } from "../../api/demo-identity";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { usesMockApi } from "../../api";
import { useKbArticles, useKbCategories, useSatisfactionSettings, useWidgetSettings, useWorkspace } from "../../api/queries";
import { ButtonLink } from "../../components/button";
import { PageFrame, PageHeader } from "../../components/layout";
import { SectionError, Skeleton } from "../../components/states";
import { Segmented } from "../../components/toggles";
import { WidgetPreview } from "../../widget/widget-preview";
import { useHelpCentreSettings } from "../../help-centre/queries";
import { useAwayUntil } from "../../widget/use-away-until";
import { createWidgetApi } from "../../widget/widget-api";

/**
 * /dev/widget: the widget on a pretend customer website, to try the whole
 * flow (articles, AI answer, live chat, contact form). Uses the workspace's
 * real widget settings and brand colour. Against the Worker (VITE_API=http)
 * the live chat is real (it reaches the inbox, and replies come back), and so
 * is the AI answer.
 */
export function WidgetDemoPage() {
  const { t } = useTranslation("gallery");
  const widget = useWidgetSettings();
  const workspace = useWorkspace();
  const helpCentre = useHelpCentreSettings();
  const articles = useKbArticles(null);
  const categories = useKbCategories();
  const satisfaction = useSatisfactionSettings();
  const [teamOnline, setTeamOnline] = useState(true);
  const awayUntil = useAwayUntil();
  const spamProtection = useLiveSpamProtection(widget.data?.embedKey);
  const isLoading = widget.isPending || workspace.isPending || satisfaction.isPending;
  const failed = widget.isError || workspace.isError || satisfaction.isError;
  const retrying = widget.isFetching || workspace.isFetching || satisfaction.isFetching;

  function retry() {
    void widget.refetch();
    void workspace.refetch();
    void satisfaction.refetch();
  }

  return (
    <PageFrame width="wide">
      <PageHeader
        title={t("widgetDemo.title")}
        description={t("widgetDemo.description")}
        actions={
          <>
            <Segmented<"online" | "away">
              label={t("widgetDemo.teamStatus")}
              value={teamOnline ? "online" : "away"}
              onChange={(status) => setTeamOnline(status === "online")}
              options={[
                { value: "online", label: t("widgetDemo.online") },
                { value: "away", label: t("widgetDemo.away") },
              ]}
            />
            <ButtonLink to="/settings/widget" size="small">
              {t("widgetDemo.settings")}
            </ButtonLink>
          </>
        }
      />
      {isLoading ? <Skeleton className="h-[740px] w-full" /> : null}
      {failed ? <SectionError what={t("widgetDemo.title")} onRetry={retry} retrying={retrying} /> : null}
      {widget.data && workspace.data && satisfaction.data ? (
        <div className="@container relative min-h-[740px] overflow-hidden rounded-panel border border-line bg-widget-page">
          <PretendWebsite name={workspace.data.name} />
          {/* Spans the demo's width, so the panel shrinks to fit a phone; on a phone it takes the page's gutters, not more. The widget places itself left or right. */}
          <div className="absolute inset-x-0 bottom-5 @sm:inset-x-5">
            <WidgetPreview
              key={String(teamOnline)}
              settings={widget.data}
              satisfaction={satisfaction.data}
              brandColor={workspace.data.brandColor}
              workspaceName={workspace.data.name}
              teammateName={exampleIdentity.agentName}
              logoUrl={workspace.data.logoUrl}
              helpCentreName={helpCentre.data?.title ?? ""}
              articles={articles.data}
              categories={categories.data}
              publicCategoryIds={helpCentre.data?.publicCategoryIds}
              teamOnline={teamOnline}
              startOpen={false}
              awayUntil={awayUntil}
              liveChat={liveChatFor(widget.data.embedKey, spamProtection)}
            />
          </div>
        </div>
      ) : null}
    </PageFrame>
  );
}

/**
 * Against the Worker, whether the real widget asks for the spam check: its public config
 * says, since that also depends on the install having Turnstile's keys. Off until it loads.
 */
function useLiveSpamProtection(embedKey: string | undefined): boolean {
  const config = useQuery({
    queryKey: ["widget-demo", "config", embedKey],
    queryFn: () => createWidgetApi("/api").config(embedKey ?? ""),
    enabled: !usesMockApi && embedKey !== undefined,
  });
  return config.data?.settings.spamProtection === true;
}

/** On mock data the chat's replies and the AI answer are simulated; against the Worker both are real. */
function liveChatFor(embedKey: string, spamProtection: boolean): { embedKey: string; spamProtection: boolean } | undefined {
  if (usesMockApi) {
    return undefined;
  }
  return { embedKey, spamProtection };
}

/** Grey blocks standing in for the customer's own website behind the widget. */
function PretendWebsite({ name }: { name: string }) {
  return (
    <div className="flex flex-col gap-6 p-8" aria-hidden="true">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-widget-text">{name}</span>
        <div className="flex gap-4">
          <span className="h-2.5 w-14 rounded bg-widget-line" />
          <span className="h-2.5 w-14 rounded bg-widget-line" />
          <span className="h-2.5 w-14 rounded bg-widget-line" />
        </div>
      </div>
      <div className="flex max-w-lg flex-col gap-3 pt-10">
        <span className="h-6 w-3/4 rounded bg-widget-line" />
        <span className="h-3 w-full rounded bg-widget-line" />
        <span className="h-3 w-5/6 rounded bg-widget-line" />
      </div>
      <div className="grid max-w-3xl grid-cols-3 gap-4 pt-6">
        <span className="h-28 rounded-lg bg-widget-bg" />
        <span className="h-28 rounded-lg bg-widget-bg" />
        <span className="h-28 rounded-lg bg-widget-bg" />
      </div>
    </div>
  );
}
