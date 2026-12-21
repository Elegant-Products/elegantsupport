import { useTranslation } from "react-i18next";
import type { PushDevice } from "../../../shared/types";
import { usePushDevices, useTurnOffPush, useTurnOnPush } from "../../api/queries";
import { Button } from "../../components/button";
import { Callout } from "../../components/callout";
import { Panel } from "../../components/layout";
import { InlineMessage, SectionError, SkeletonRows } from "../../components/states";
import { formatDate } from "../../lib/format";
import { errorMessage } from "../../lib/validation";
import { thisBrowser, usePushHere, type PushHere } from "../../notifications/push";

/**
 * Settings → You → Notifications → Push notifications: turn push on for this
 * browser, see every device it's on for, and remove any of them. Which kinds go
 * out as push is the Push column of the grid above.
 */
export function PushDevicesPanel() {
  const { t } = useTranslation("notification-settings");
  const devices = usePushDevices();
  const here = usePushHere();
  const turnOn = useTurnOnPush();
  const turnOff = useTurnOffPush();

  const onHere = here.endpoint !== null && devices.data?.some((device) => device.endpoint === here.endpoint) === true;
  const canTurnOnHere = here.support === "supported" && here.permission !== "denied" && !onHere;

  function turnOnHere() {
    const { browser, system } = thisBrowser();
    const label = system === "" ? browser : t("push.deviceLabel", { browser, system });
    turnOn.mutate(label, { onSettled: here.refresh });
  }

  function remove(device: PushDevice) {
    turnOff.mutate(device, { onSettled: here.refresh });
  }

  const turnOnButton = canTurnOnHere ? (
    <Button variant="primary" loading={turnOn.isPending} onClick={turnOnHere}>
      {t("push.turnOn")}
    </Button>
  ) : null;

  return (
    <Panel title={t("push.title")} description={t("push.description")} actions={turnOnButton}>
      <div className="flex flex-col gap-4">
        <PushHereNote here={here} />
        <TurnOnError error={turnOn.error} />
        {turnOff.error ? <InlineMessage tone="error">{errorMessage(turnOff.error, t("common:states.saveFailed"))}</InlineMessage> : null}
        {devices.isPending ? <SkeletonRows rows={2} /> : null}
        {devices.isError ? <SectionError what={t("push.what")} onRetry={() => void devices.refetch()} retrying={devices.isFetching} /> : null}
        {devices.data?.length === 0 ? <p className="text-muted">{t("push.none")}</p> : null}
        {devices.data && devices.data.length > 0 ? (
          <ul className="flex flex-col">
            {devices.data.map((device) => (
              <DeviceRow
                key={device.id}
                device={device}
                isHere={device.endpoint === here.endpoint}
                removing={turnOff.isPending && turnOff.variables.id === device.id}
                onRemove={() => remove(device)}
              />
            ))}
          </ul>
        ) : null}
      </div>
    </Panel>
  );
}

function TurnOnError({ error }: { error: Error | null }) {
  const { t } = useTranslation("notification-settings");
  const message = errorMessage(error, t("push.turnOnFailed"));
  if (message === null) {
    return null;
  }
  return <InlineMessage tone="error">{message}</InlineMessage>;
}

interface DeviceRowProps {
  device: PushDevice;
  isHere: boolean;
  removing: boolean;
  onRemove: () => void;
}

function DeviceRow({ device, isHere, removing, onRemove }: DeviceRowProps) {
  const { t } = useTranslation("notification-settings");
  return (
    <li className="flex items-center justify-between gap-3 border-b border-line py-3 last:border-b-0">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="font-medium text-ink">
          {device.label}
          {isHere ? <span className="ml-2 text-[13px] font-normal text-muted">{t("push.thisDevice")}</span> : null}
        </span>
        <span className="text-[13px] text-muted">{t("push.added", { date: formatDate(device.createdAt) })}</span>
      </div>
      <Button size="small" variant="danger" loading={removing} aria-label={t("push.removeLabel", { device: device.label })} onClick={onRemove}>
        {t("push.remove")}
      </Button>
    </li>
  );
}

/** Why push can't be turned on in this browser, when it can't. Nothing when it can. */
function PushHereNote({ here }: { here: PushHere }) {
  const { t } = useTranslation("notification-settings");
  if (here.support === "needsHomeScreen") {
    return (
      <Callout tone="info" title={t("push.homeScreenTitle")}>
        {t("push.homeScreenBody")}
      </Callout>
    );
  }
  if (here.support === "unsupported") {
    return <Callout tone="info">{t("push.unsupported")}</Callout>;
  }
  if (here.permission === "denied") {
    return (
      <Callout tone="warn" title={t("push.deniedTitle")}>
        {t("push.deniedBody")}
      </Callout>
    );
  }
  return null;
}
