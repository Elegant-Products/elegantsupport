import { useTranslation } from "react-i18next";
import { Globe } from "lucide-react";
import type { WidgetSite } from "../../../shared/types";
import { useAllowWidgetSite, useWidgetSites } from "../../api/queries";
import { Badge } from "../../components/badges";
import { Button } from "../../components/button";
import { Callout } from "../../components/callout";
import { InlineMessage } from "../../components/states";
import { formatDate } from "../../lib/format";
import { errorMessage } from "../../lib/validation";

/** Where the widget really is: the websites that show it, and the ones that have the snippet but aren't allowed yet. */
export function WidgetSites() {
  const { t } = useTranslation("settings");
  const sites = useWidgetSites({ waiting: false });

  if (!sites.data) {
    return null;
  }
  const liveSites = sites.data.filter((site) => site.allowed);
  const refusedSites = sites.data.filter((site) => !site.allowed);

  return (
    <div className="flex flex-col gap-3">
      <span className="text-[13px] font-medium text-ink">{t("widget.sites.label")}</span>
      {sites.data.length === 0 ? <p className="text-[13px] text-muted">{t("widget.sites.waiting")}</p> : null}
      {liveSites.length > 0 ? (
        <ul className="flex flex-col divide-y divide-line rounded-control border border-line">
          {liveSites.map((site) => (
            <LiveSiteRow key={site.hostname} site={site} />
          ))}
        </ul>
      ) : null}
      {refusedSites.map((site) => (
        <RefusedWidgetSite key={site.hostname} hostname={site.hostname} />
      ))}
    </div>
  );
}

function LiveSiteRow({ site }: { site: WidgetSite }) {
  const { t } = useTranslation("settings");
  return (
    <li className="flex items-center gap-2.5 px-3 py-2">
      <Globe className="size-4 shrink-0 text-muted" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-ink">{site.hostname}</span>
      <span className="text-[13px] text-muted">{t("widget.sites.seen", { date: formatDate(site.lastSeenAt) })}</span>
      <Badge tone="success">{t("widget.sites.live")}</Badge>
    </li>
  );
}

/** A website that has the snippet but may not show the widget, with the button that allows it. */
export function RefusedWidgetSite({ hostname }: { hostname: string }) {
  const { t } = useTranslation("settings");
  const allowSite = useAllowWidgetSite();

  return (
    <Callout tone="warn">
      <div className="flex flex-col items-start gap-2">
        <p>{t("widget.sites.refused", { site: hostname })}</p>
        <Button size="small" onClick={() => allowSite.mutate(hostname)} loading={allowSite.isPending}>
          {t("widget.sites.allow", { site: hostname })}
        </Button>
        {allowSite.isError ? <InlineMessage tone="error">{errorMessage(allowSite.error, t("widget.sites.allowFailed"))}</InlineMessage> : null}
      </div>
    </Callout>
  );
}
