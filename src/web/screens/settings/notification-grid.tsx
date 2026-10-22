import { useState } from "react";
import { useTranslation } from "react-i18next";
import { channelsFor } from "../../../shared/notification-preferences";
import type { NotificationChannel, NotificationKind, NotificationPreferences } from "../../../shared/types";
import { Button } from "../../components/button";
import { Callout } from "../../components/callout";
import { Checkbox } from "../../components/toggles";
import { getNotificationKinds, type NotificationKindDisplay } from "../../extensions";
import { useDesktopPermission, type DesktopPermission } from "../../notifications/desktop-permission";

const CHANNELS: NotificationChannel[] = ["inApp", "email", "desktop"];

/** The kind's name on the left, a column per channel. */
const ROW_CLASSES = "grid grid-cols-[minmax(0,1fr)_repeat(3,4.5rem)] items-center gap-x-2 @max-sm:grid-cols-[minmax(0,1fr)_repeat(3,3.5rem)]";

type Kinds = NotificationPreferences["kinds"];

interface NotificationGridProps {
  preferences: NotificationPreferences;
  onChange: (kinds: Kinds) => void;
}

/** True when any kind has Desktop on. */
function anyDesktopOn(preferences: NotificationPreferences, kinds: NotificationKindDisplay[]): boolean {
  for (const display of kinds) {
    if (channelsFor(preferences, display.kind).desktop) {
      return true;
    }
  }
  return false;
}

/**
 * A row per registered notification kind, a checkbox per channel. Turning
 * Desktop on asks the browser for permission first; if the agent blocks it,
 * the box stays off and a note says how to allow it.
 */
export function NotificationGrid({ preferences, onChange }: NotificationGridProps) {
  const { t } = useTranslation("notification-settings");
  const kinds = getNotificationKinds();
  const desktop = useDesktopPermission();
  // The agent just tried to turn Desktop on and the browser said no.
  const [blocked, setBlocked] = useState(false);

  function setChannel(kind: NotificationKind, channel: NotificationChannel, on: boolean) {
    const channels = { ...channelsFor(preferences, kind), [channel]: on };
    onChange({ ...preferences.kinds, [kind]: channels });
  }

  async function setDesktop(kind: NotificationKind, on: boolean) {
    if (!on) {
      setChannel(kind, "desktop", false);
      return;
    }
    const answer = await desktop.request();
    if (answer === "granted") {
      setBlocked(false);
      setChannel(kind, "desktop", true);
      return;
    }
    setBlocked(true);
  }

  function toggle(kind: NotificationKind, channel: NotificationChannel, on: boolean) {
    if (channel === "desktop") {
      void setDesktop(kind, on);
      return;
    }
    setChannel(kind, channel, on);
  }

  return (
    <div className="flex flex-col gap-4">
      <DesktopNote permission={desktop.permission} blocked={blocked} desktopOn={anyDesktopOn(preferences, kinds)} onAllow={() => void desktop.request()} />
      <div role="table" aria-label={t("grid.title")} className="flex flex-col">
        <div role="row" className={`${ROW_CLASSES} border-b border-line pb-2`}>
          <span role="columnheader" className="text-xs font-medium text-muted">
            {t("grid.kind")}
          </span>
          {CHANNELS.map((channel) => (
            <span key={channel} role="columnheader" className="text-center text-xs font-medium text-muted">
              {t(`channels.${channel}`)}
            </span>
          ))}
        </div>
        {kinds.map((display) => (
          <KindRow
            key={display.kind}
            display={display}
            preferences={preferences}
            desktopUnsupported={desktop.permission === "unsupported"}
            onToggle={(channel, on) => toggle(display.kind, channel, on)}
          />
        ))}
      </div>
    </div>
  );
}

interface KindRowProps {
  display: NotificationKindDisplay;
  preferences: NotificationPreferences;
  desktopUnsupported: boolean;
  onToggle: (channel: NotificationChannel, on: boolean) => void;
}

function KindRow({ display, preferences, desktopUnsupported, onToggle }: KindRowProps) {
  const { t } = useTranslation("notification-settings");
  const channels = channelsFor(preferences, display.kind);
  const Icon = display.icon;
  const label = t(display.labelKey);

  return (
    <div role="row" className={`${ROW_CLASSES} border-b border-line py-3 last:border-b-0`}>
      <div role="rowheader" className="flex min-w-0 items-start gap-2.5">
        <Icon className="mt-0.5 size-4 shrink-0 text-muted @max-sm:hidden" aria-hidden="true" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="font-medium text-ink">{label}</span>
          <span className="text-[13px] text-muted">{t(display.descriptionKey)}</span>
        </div>
      </div>
      {CHANNELS.map((channel) => (
        <div key={channel} role="cell" className="flex justify-center">
          <Checkbox
            hideLabel
            checked={channels[channel]}
            disabled={channel === "desktop" && desktopUnsupported}
            onChange={(on) => onToggle(channel, on)}
            label={t("grid.cellLabel", { kind: label, channel: t(`channels.${channel}`) })}
          />
        </div>
      ))}
    </div>
  );
}

interface DesktopNoteProps {
  permission: DesktopPermission;
  blocked: boolean;
  desktopOn: boolean;
  onAllow: () => void;
}

/** Why desktop notifications won't show, when they won't. Nothing when they will, or when none are on. */
function DesktopNote({ permission, blocked, desktopOn, onAllow }: DesktopNoteProps) {
  const { t } = useTranslation("notification-settings");
  if (permission === "unsupported") {
    return <Callout tone="info">{t("desktop.unsupported")}</Callout>;
  }
  if (permission === "denied" && (blocked || desktopOn)) {
    return (
      <Callout tone="warn" title={t("desktop.deniedTitle")}>
        {t("desktop.deniedBody")}
      </Callout>
    );
  }
  if (permission === "default" && desktopOn) {
    return (
      <Callout tone="info" title={t("desktop.notAllowedTitle")}>
        <div className="flex flex-col items-start gap-2">
          <p>{t("desktop.notAllowedBody")}</p>
          <Button size="small" onClick={onAllow}>
            {t("desktop.allow")}
          </Button>
        </div>
      </Callout>
    );
  }
  return null;
}
