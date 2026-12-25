import type { Ref } from "react";
import type { WidgetCustomerSettings, WidgetRatingSettings } from "../../shared/types";
import { Launcher } from "./launcher";
import { ReplyPopup } from "./reply-popup";
import { useHeldChat } from "./use-held-chat";
import type { WidgetView } from "./use-widget-view";
import { WidgetFlow } from "./widget-flow";
import { brandName, type WidgetBrand } from "./widget-header";
import { WidgetPanel } from "./widget-panel";
import type { WidgetSource } from "./widget-source";

interface WidgetWindowProps {
  view: WidgetView;
  brand: WidgetBrand;
  settings: WidgetCustomerSettings;
  /** How a chat's "Chat ended" screen asks for a rating; null when ratings are off. */
  rating: WidgetRatingSettings | null;
  source: WidgetSource;
  /** Whether anyone on the team is online, for the chat. */
  teamOnline: boolean;
  /** Opening does more on the customer's site than in the preview. */
  onOpen: () => void;
  onClose: () => void;
  launcherRef?: Ref<HTMLButtonElement>;
}

/** The whole widget: the panel, a reply popping up while it is closed, and the launcher. The dashboard's preview and widget.js both show exactly this. */
export function WidgetWindow({ view, brand, settings, rating, source, teamOnline, onOpen, onClose, launcherRef }: WidgetWindowProps) {
  const sideBySide = view.enlarged && settings.layout === "tabs" && settings.liveChat;
  const chat = useHeldChat({ live: source.history, widgetOpen: view.open, sideBySide });
  const reply = chat.replyToPopUp;

  function openChat() {
    chat.show();
    onOpen();
  }

  function toggle() {
    if (view.open) {
      onClose();
      return;
    }
    onOpen();
  }

  return (
    <>
      <WidgetPanel open={view.open} enlarged={view.enlarged} sideBySide={sideBySide} label={brandName(brand)} onShrink={view.toggleSize}>
        <WidgetFlow
          brand={brand}
          frame={{ enlarged: view.enlarged, onToggleSize: view.toggleSize, onClose }}
          sideBySide={sideBySide}
          settings={settings}
          rating={rating}
          source={source}
          teamOnline={teamOnline}
          chat={chat}
        />
      </WidgetPanel>
      {reply ? <ReplyPopup reply={reply} brandColor={brand.brandColor} onOpen={openChat} onDismiss={chat.dismissPopUp} /> : null}
      <Launcher
        buttonRef={launcherRef}
        brandColor={brand.brandColor}
        label={settings.launcherLabel}
        open={view.open}
        unread={chat.unread}
        covered={view.enlarged}
        onToggle={toggle}
      />
    </>
  );
}
