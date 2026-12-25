import { useMemo, useRef } from "react";
import type { Id, KbArticle, KbCategory, SatisfactionSettings, WidgetCustomerSettings } from "../../shared/types";
import { cx } from "../lib/cx";
import { createPreviewSource } from "./preview-source";
import { useFocusTrap } from "./use-focus-trap";
import { useWidgetView } from "./use-widget-view";
import { createWidgetApi } from "./widget-api";
import type { LiveWidget } from "./widget-source";
import { WidgetWindow } from "./widget-window";

/** The same empty lists while the knowledge base loads, so the preview's source doesn't change on every render. */
const NO_ARTICLES: KbArticle[] = [];
const NO_CATEGORIES: KbCategory[] = [];
const NO_IDS: Id[] = [];

/**
 * A working preview of the website widget in the dashboard, with the same steps
 * as widget.js (WidgetWindow). It works on the knowledge base the dashboard has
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
  categories: KbCategory[] | undefined;
  /** The categories the help centre shows customers; undefined while its settings load. */
  publicCategoryIds: Id[] | undefined;
  /** Start with the panel open (the settings page) or closed (the demo page). */
  startOpen?: boolean;
  /** Whether anyone on the team is online, for the chat option. */
  teamOnline?: boolean;
  /** The teammate who joins chats in the preview. */
  teammateName: string;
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
  categories,
  publicCategoryIds,
  startOpen = true,
  teamOnline = true,
  teammateName,
  awayUntil,
  liveChat,
}: WidgetPreviewProps) {
  const view = useWidgetView(startOpen);
  const containerRef = useRef<HTMLDivElement>(null);
  const liveEmbedKey = liveChat?.embedKey;
  const liveSpamProtection = liveChat?.spamProtection === true;
  const knowledge = useMemo(
    () => ({
      articles: articles ?? NO_ARTICLES,
      categories: categories ?? NO_CATEGORIES,
      publicCategoryIds: publicCategoryIds ?? NO_IDS,
    }),
    [articles, categories, publicCategoryIds],
  );
  const source = useMemo(
    () => createPreviewSource(knowledge, { live: liveWidgetFor(liveEmbedKey, liveSpamProtection), teammateName }),
    [knowledge, liveEmbedKey, liveSpamProtection, teammateName],
  );
  const placeOnLeft = settings.position === "left";
  // As the Worker decides it for widget.js: with someone there to chat, the team isn't away.
  const someoneCanChat = settings.liveChat && teamOnline;
  const shownAwayUntil = someoneCanChat ? null : awayUntil;

  let rating: SatisfactionSettings | null = null;
  if (satisfaction.enabled) {
    rating = satisfaction;
  }

  // At its small size the preview is part of the page; enlarged, it covers the page like a dialog.
  useFocusTrap({ containerRef, open: view.enlarged, onEscape: view.toggleSize });

  return (
    <div ref={containerRef} className={cx("flex max-w-full flex-col gap-3", placeOnLeft ? "items-start" : "items-end")}>
      <WidgetWindow
        view={view}
        brand={{ brandColor, workspaceName, logoUrl, helpCentreName, welcome: settings.welcomeMessage, awayUntil: shownAwayUntil }}
        settings={settings}
        rating={rating}
        source={source}
        teamOnline={teamOnline}
        onOpen={view.show}
        onClose={view.close}
      />
    </div>
  );
}
