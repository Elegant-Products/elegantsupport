import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Id, PushDevice } from "../../../shared/types";
import { usePushDevices, useTestPush, useTurnOffPush, useTurnOnPush } from "../../api/queries";
import { Button } from "../../components/button";
import { Callout } from "../../components/callout";
import { Panel } from "../../components/layout";
import { InlineMessage, SectionError, SkeletonRows } from "../../components/states";
import { formatDate } from "../../lib/format";
import { desktopApp, mobileApp } from "../../lib/native-app";
import { errorMessage } from "../../lib/validation";
import { thisBrowser, usePushHere, type PushHere } from "../../notifications/push";

/**
 * Settings → You → Notifications → Push notifications: turn push on for this
 * browser or the mobile app, see every device it's on for, send any of them a test, and remove any
 * of them. Which kinds go out as push is the Push column of the grid above.
 *
 * A test asks whether the notification showed up, because the browser can't tell:
 * it reports notifications as allowed even while the computer or phone hides them.
 */

/** What the agent said after a test: not yet, it showed up, or it didn't. */
type TestAnswer = "asking" | "works" | "hidden";

interface TestCheck {
  deviceId: Id;
  answer: TestAnswer;
}
export function PushDevicesPanel() {
  const { t } = useTranslation("notification-settings");
  const devices = usePushDevices();
  const here = usePushHere();
  const turnOn = useTurnOnPush();
  const turnOff = useTurnOffPush();
  const test = useTestPush();
  const [check, setCheck] = useState<TestCheck | null>(null);

  const onHere = here.endpoint !== null && devices.data?.some((device) => device.endpoint === here.endpoint) === true;
  const canTurnOnHere = here.support === "supported" && here.permission !== "denied" && !onHere;

  function labelForHere(): string {
    if (mobileApp) {
      return mobileApp.deviceLabel;
    }
    const { browser, system } = thisBrowser();
    if (system === "") {
      return browser;
    }
    return t("push.deviceLabel", { browser, system });
  }

  function turnOnHere() {
    turnOn.mutate(labelForHere(), { onSettled: here.refresh });
  }

  function remove(device: PushDevice) {
    turnOff.mutate(device, { onSettled: here.refresh });
  }

  function sendTest(device: PushDevice) {
    setCheck(null);
    const message = { title: t("push.testTitle"), body: t("push.testBody", { device: device.label }) };
    test.mutate({ deviceId: device.id, message }, { onSuccess: () => setCheck({ deviceId: device.id, answer: "asking" }) });
  }

  function answerFor(device: PushDevice): TestAnswer | null {
    if (check === null || check.deviceId !== device.id) {
      return null;
    }
    return check.answer;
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
        {test.error ? <InlineMessage tone="error">{errorMessage(test.error, t("push.testFailed"))}</InlineMessage> : null}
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
                testing={test.isPending && test.variables.deviceId === device.id}
                onTest={() => sendTest(device)}
                answer={answerFor(device)}
                onAnswer={(answer) => setCheck({ deviceId: device.id, answer })}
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
  testing: boolean;
  onTest: () => void;
  /** The agent's answer after a test of this device; null when it hasn't been tested. */
  answer: TestAnswer | null;
  onAnswer: (answer: TestAnswer) => void;
}

function DeviceRow({ device, isHere, removing, onRemove, testing, onTest, answer, onAnswer }: DeviceRowProps) {
  const { t } = useTranslation("notification-settings");
  return (
    <li className="flex flex-col gap-3 border-b border-line py-3 last:border-b-0">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="font-medium text-ink">
            {device.label}
            {isHere ? <span className="ml-2 text-[13px] font-normal text-muted">{t("push.thisDevice")}</span> : null}
          </span>
          <span className="text-[13px] text-muted">{t("push.added", { date: formatDate(device.createdAt) })}</span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button size="small" loading={testing} aria-label={t("push.testLabel", { device: device.label })} onClick={onTest}>
            {t("push.test")}
          </Button>
          <Button size="small" variant="danger" loading={removing} aria-label={t("push.removeLabel", { device: device.label })} onClick={onRemove}>
            {t("push.remove")}
          </Button>
        </div>
      </div>
      {answer !== null ? <TestResult device={device} answer={answer} onAnswer={onAnswer} /> : null}
    </li>
  );
}

/** After a test: did it show up? Then either "push works" or how to stop the device hiding it. */
function TestResult({ device, answer, onAnswer }: { device: PushDevice; answer: TestAnswer; onAnswer: (answer: TestAnswer) => void }) {
  const { t } = useTranslation("notification-settings");
  if (answer === "works") {
    return <InlineMessage tone="success">{t("push.works", { device: device.label })}</InlineMessage>;
  }
  if (answer === "hidden") {
    return (
      <Callout tone="warn" title={t("push.hiddenTitle", { device: device.label })}>
        {t("push.hiddenLead")} {t(fixFor(device.label))}
      </Callout>
    );
  }
  return <DidItShow question={t("push.didItShow", { device: device.label })} onAnswer={onAnswer} />;
}

function DidItShow({ question, onAnswer }: { question: string; onAnswer: (answer: TestAnswer) => void }) {
  const { t } = useTranslation("notification-settings");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[13px] text-ink">{question}</span>
      <Button size="small" onClick={() => onAnswer("works")}>
        {t("push.yes")}
      </Button>
      <Button size="small" onClick={() => onAnswer("hidden")}>
        {t("push.no")}
      </Button>
    </div>
  );
}

/**
 * Where to look on the device a label names, like "Chrome on macOS". The label holds
 * the system's own name (from thisBrowser in notifications/push.ts) or the mobile app's
 * ("iPhone app"), which are the same in every language.
 */
function fixFor(label: string) {
  if (label === "Android app") {
    return "push.fix.androidApp" as const;
  }
  if (label.includes("macOS")) {
    return "push.fix.macOS" as const;
  }
  if (label.includes("Windows")) {
    return "push.fix.windows" as const;
  }
  if (label.includes("Android")) {
    return "push.fix.android" as const;
  }
  if (label.includes("iPhone") || label.includes("iPad")) {
    return "push.fix.ios" as const;
  }
  return "push.fix.other" as const;
}

/** Why push can't be turned on in this browser, when it can't. Nothing when it can. */
function PushHereNote({ here }: { here: PushHere }) {
  const { t } = useTranslation("notification-settings");
  if (here.support === "desktopApp") {
    return <DesktopAppNote />;
  }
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
  if (here.permission === "denied" && mobileApp) {
    return (
      <Callout tone="warn" title={t("push.appDeniedTitle")}>
        {t("push.appDeniedBody")}
      </Callout>
    );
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

/** The desktop app shows notifications without push. The test shows one the same way a real one does. */
function DesktopAppNote() {
  const { t } = useTranslation("notification-settings");
  const [answer, setAnswer] = useState<TestAnswer | null>(null);

  function sendTest() {
    desktopApp?.showNotification({ title: t("push.testTitle"), body: t("push.desktopTestBody"), ticketId: null });
    setAnswer("asking");
  }

  return (
    <>
      <Callout tone="info" title={t("push.desktopTitle")}>
        <p>{t("push.desktopBody")}</p>
        <Button size="small" className="mt-2 self-start" onClick={sendTest}>
          {t("push.test")}
        </Button>
      </Callout>
      {answer !== null ? <DesktopTestResult answer={answer} onAnswer={setAnswer} /> : null}
    </>
  );
}

/** Where to allow the app's notifications. The desktop app runs on macOS and Windows only. */
function desktopFix() {
  if (thisBrowser().system === "macOS") {
    return "push.desktopFix.macOS" as const;
  }
  return "push.desktopFix.windows" as const;
}

/** The computer can block the app's notifications without the app knowing, so the agent says whether the test showed up. */
function DesktopTestResult({ answer, onAnswer }: { answer: TestAnswer; onAnswer: (answer: TestAnswer) => void }) {
  const { t } = useTranslation("notification-settings");
  if (answer === "works") {
    return <InlineMessage tone="success">{t("push.desktopWorks")}</InlineMessage>;
  }
  if (answer === "hidden") {
    return (
      <Callout tone="warn" title={t("push.desktopHiddenTitle")}>
        <p>{t(desktopFix())}</p>
        <Button size="small" className="mt-2 self-start" onClick={() => desktopApp?.openNotificationSettings()}>
          {t("push.openSettings")}
        </Button>
      </Callout>
    );
  }
  return <DidItShow question={t("push.desktopDidItShow")} onAnswer={onAnswer} />;
}
