import { useTranslation } from "react-i18next";
import { channelsFor } from "../../../shared/notification-preferences";
import type { NotificationChannel, NotificationKind, NotificationPreferences } from "../../../shared/types";
import { Checkbox } from "../../components/toggles";
import { getNotificationKinds, type NotificationKindDisplay } from "../../extensions";

const CHANNELS: NotificationChannel[] = ["inApp", "email", "push"];

/** The kind's name on the left, a column per channel. */
const ROW_CLASSES = "grid grid-cols-[minmax(0,1fr)_repeat(3,4.5rem)] items-center gap-x-2 @max-sm:grid-cols-[minmax(0,1fr)_repeat(3,3.5rem)]";

type Kinds = NotificationPreferences["kinds"];

interface NotificationGridProps {
  preferences: NotificationPreferences;
  onChange: (kinds: Kinds) => void;
}

/**
 * A row per registered notification kind, a checkbox per channel. Push reaches
 * every device the agent turned it on for (PushDevicesPanel), so the boxes here
 * don't depend on this browser.
 */
export function NotificationGrid({ preferences, onChange }: NotificationGridProps) {
  const { t } = useTranslation("notification-settings");
  const kinds = getNotificationKinds();

  function toggle(kind: NotificationKind, channel: NotificationChannel, on: boolean) {
    const channels = { ...channelsFor(preferences, kind), [channel]: on };
    onChange({ ...preferences.kinds, [kind]: channels });
  }

  return (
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
        <KindRow key={display.kind} display={display} preferences={preferences} onToggle={(channel, on) => toggle(display.kind, channel, on)} />
      ))}
    </div>
  );
}

interface KindRowProps {
  display: NotificationKindDisplay;
  preferences: NotificationPreferences;
  onToggle: (channel: NotificationChannel, on: boolean) => void;
}

function KindRow({ display, preferences, onToggle }: KindRowProps) {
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
            onChange={(on) => onToggle(channel, on)}
            label={t("grid.cellLabel", { kind: label, channel: t(`channels.${channel}`) })}
          />
        </div>
      ))}
    </div>
  );
}
