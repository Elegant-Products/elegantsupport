import { useMemo, useState } from "react";
import type { KbArticle, SatisfactionSettings, WidgetCustomerSettings } from "../../shared/types";
import { cx } from "../lib/cx";
import { Launcher } from "./launcher";
import { createPreviewSource } from "./preview-source";
import { createWidgetApi } from "./widget-api";
import { WidgetFlow } from "./widget-flow";
import { WidgetPanel } from "./widget-panel";
import type { LiveWidget } from "./widget-source";

/** One empty list while the knowledge base loads, so the preview's source doesn't change on every render. */
const NO_ARTICLES: KbArticle[] = [];

/**
 * A working preview of the website widget in the dashboard, with the same steps
 * as widget.js (WidgetFlow). It works on the knowledge base the dashboard has
 * loaded and sends nothing, except on the demo page against the Worker, which
 * passes `liveChat` and uses the real chat and AI answer. Used on Settings →
 * Website widget and at /dev/widget.
 */

interface WidgetPreviewProps {
  settings: WidgetCustomerSettings;
  /** Whether a chat's "Chat ended" screen asks for a rating, and how. */
  satisfaction: SatisfactionSettings;
  brandColor: string;
  workspaceName: string;
  /** The workspace's logo; null shows its initials. */
  logoUrl: string | null;
  helpCentreName: string;
  /** The knowledge base; undefined while it loads. */
  articles: KbArticle[] | undefined;
  /** Start with the panel open (the settings page) or closed (the demo page). */
  startOpen?: boolean;
  /** Whether anyone on the team is online, for the chat option. */
  teamOnline?: boolean;
  /** The teammate who joins chats in the preview. */
  teammateName?: string;
  /** When the team opens again, while it is outside business hours; null while it is open. */
  awayUntil: Date | null;
  /**
   * Use the Worker's real widget API with this embed key, for the chat and the AI answer,
   * instead of simulating them (the demo page against the Worker). With spam protection on,
   * as the widget's public config says, a chat passes the spam check first.
   */
  liveChat?: { embedKey: string; spamProtection: boolean };
}

/** The demo runs inside the helpdesk, so the widget's API is at its own /api. */
function liveWidgetFor(liveEmbedKey: string | undefined, spamProtection: boolean): LiveWidget | null {
  if (!liveEmbedKey) {
    return null;
  }
  const api = createWidgetApi("/api");
  let turnstileFrameUrl: string | null = null;
  if (spamProtection) {
    turnstileFrameUrl = api.turnstileFrameUrl(liveEmbedKey);
  }
  return { api, embedKey: liveEmbedKey, turnstileFrameUrl };
}

export function WidgetPreview({
  settings,
  satisfaction,
  brandColor,
  workspaceName,
  logoUrl,
  helpCentreName,
  articles,
  startOpen = true,
  teamOnline = true,
  teammateName = "Sara Malik",
  awayUntil,
  liveChat,
}: WidgetPreviewProps) {
  const [open, setOpen] = useState(startOpen);
  const liveEmbedKey = liveChat?.embedKey;
  const liveSpamProtection = liveChat?.spamProtection === true;
  const knownArticles = articles ?? NO_ARTICLES;
  const source = useMemo(
    () => createPreviewSource(knownArticles, { live: liveWidgetFor(liveEmbedKey, liveSpamProtection), teammateName }),
    [knownArticles, liveEmbedKey, liveSpamProtection, teammateName],
  );
  const placeOnLeft = settings.position === "left";

  let rating: SatisfactionSettings | null = null;
  if (satisfaction.enabled) {
    rating = satisfaction;
  }

  return (
    <div className={cx("flex max-w-full flex-col gap-3", placeOnLeft ? "items-start" : "items-end")}>
      <WidgetPanel
        open={open}
        brandColor={brandColor}
        workspaceName={workspaceName}
        logoUrl={logoUrl}
        helpCentreName={helpCentreName}
        welcome={settings.welcomeMessage}
        awayUntil={awayUntil}
        onClose={() => setOpen(false)}
      >
        <WidgetFlow settings={settings} rating={rating} brandColor={brandColor} source={source} teamOnline={teamOnline} />
      </WidgetPanel>
      <Launcher brandColor={brandColor} label={settings.launcherLabel} open={open} onToggle={() => setOpen((value) => !value)} />
    </div>
  );
}
