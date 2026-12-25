import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { WidgetConfig } from "../../../shared/types";
import { cx } from "../../lib/cx";
import { useFocusTrap } from "../use-focus-trap";
import { useWidgetView } from "../use-widget-view";
import type { WidgetApi } from "../widget-api";
import { WidgetWindow } from "../widget-window";
import { createRemoteSource } from "./remote-source";

interface EmbeddedWidgetProps {
  api: WidgetApi;
  embedKey: string;
  /** The config main.tsx loaded before drawing anything. */
  initialConfig: WidgetConfig;
}

function awayUntilOf(config: WidgetConfig): Date | null {
  if (!config.awayUntil) {
    return null;
  }
  return new Date(config.awayUntil);
}

/**
 * The focus ring is mixed from the accent, so on the customer's site it takes their
 * brand colour, not Elegant Support's own. The tokens are worked out on the shadow
 * root's host, so the accent is set there.
 */
function useBrandAccent(containerRef: RefObject<HTMLElement | null>, brandColor: string) {
  useEffect(() => {
    const root = containerRef.current?.getRootNode();
    if (root instanceof ShadowRoot && root.host instanceof HTMLElement) {
      root.host.style.setProperty("--es-accent", brandColor);
    }
  }, [brandColor]);
}

/**
 * The widget on the customer's site: the launcher in a bottom corner and the
 * panel above it, with the same steps as the dashboard's preview. While open,
 * keyboard focus stays in the widget. Escape makes an enlarged widget small again, then closes it.
 */
export function EmbeddedWidget({ api, embedKey, initialConfig }: EmbeddedWidgetProps) {
  const [config, setConfig] = useState(initialConfig);
  const view = useWidgetView(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const { settings } = config;
  const { supportEmail } = config;
  const source = useMemo(
    () => createRemoteSource(api, embedKey, settings.spamProtection, supportEmail),
    [api, embedKey, settings.spamProtection, supportEmail],
  );
  const placeOnLeft = settings.position === "left";

  /** Who is online and the business hours may have changed since the page loaded. A failure keeps what the widget has. */
  function refreshConfig() {
    api.config(embedKey).then(setConfig, () => undefined);
  }

  function open() {
    refreshConfig();
    view.show();
  }

  function close() {
    view.close();
    launcherRef.current?.focus();
  }

  useFocusTrap({ containerRef, open: view.open, onEscape: view.enlarged ? view.toggleSize : close });
  useBrandAccent(containerRef, config.brandColor);

  return (
    <div
      ref={containerRef}
      className={cx(
        "fixed bottom-4 z-[2147483000] flex max-h-[calc(100dvh-32px)] max-w-[calc(100vw-32px)] flex-col gap-3 font-sans text-[14px] leading-normal text-widget-text antialiased",
        placeOnLeft ? "left-4 items-start" : "right-4 items-end",
      )}
    >
      <WidgetWindow
        view={view}
        brand={{
          brandColor: config.brandColor,
          workspaceName: config.workspaceName,
          logoUrl: config.logoUrl,
          helpCentreName: config.helpCentreName,
          welcome: settings.welcomeMessage,
          awayUntil: awayUntilOf(config),
        }}
        settings={settings}
        rating={config.rating}
        source={source}
        teamOnline={config.teamOnline}
        onOpen={open}
        onClose={close}
        launcherRef={launcherRef}
      />
    </div>
  );
}
