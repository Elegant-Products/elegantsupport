import { useTranslation } from "react-i18next";
import type { NotificationPreferences } from "../../../shared/types";
import { useChangePreferences, usePreferences } from "../../api/queries";
import { Panel } from "../../components/layout";
import { SectionPage } from "../../components/section-layout";
import { InlineMessage, SectionError, SkeletonRows } from "../../components/states";
import { Switch } from "../../components/toggles";
import { NotificationGrid } from "./notification-grid";
import { PushDevicesPanel } from "./push-devices";

/**
 * Settings → You → Notifications: for each kind of notification, whether it
 * reaches the agent in the app, by email and as a push notification; the devices
 * push is on for; then the sound, and whether sounds and push notifications wait
 * until they're Online.
 * Changes save straight away.
 */
export function NotificationSettings() {
  const { t } = useTranslation("notification-settings");
  const preferences = usePreferences();
  const { change, saveFailed } = useChangePreferences();

  function changeNotifications(patch: Partial<NotificationPreferences>) {
    if (!preferences.data) {
      return;
    }
    change({ notifications: { ...preferences.data.notifications, ...patch } });
  }

  const notifications = preferences.data?.notifications;

  return (
    <SectionPage title={t("title")} description={t("description")}>
      {saveFailed ? <InlineMessage tone="error">{t("saveFailed")}</InlineMessage> : null}
      <Panel title={t("grid.title")} description={t("grid.description")}>
        {preferences.isPending ? <SkeletonRows rows={5} /> : null}
        {preferences.isError ? <SectionError what={t("what")} onRetry={() => void preferences.refetch()} retrying={preferences.isFetching} /> : null}
        {notifications ? <NotificationGrid preferences={notifications} onChange={(kinds) => changeNotifications({ kinds })} /> : null}
      </Panel>
      <PushDevicesPanel />
      {notifications ? (
        <Panel title={t("sound.title")}>
          <Switch
            checked={notifications.sound}
            onChange={(sound) => changeNotifications({ sound })}
            label={t("sound.label")}
            description={t("sound.description")}
          />
          <Switch
            checked={notifications.onlyWhenOnline}
            onChange={(onlyWhenOnline) => changeNotifications({ onlyWhenOnline })}
            label={t("onlyWhenOnline.label")}
            description={t("onlyWhenOnline.description")}
          />
        </Panel>
      ) : null}
    </SectionPage>
  );
}
