import type { PushResult } from "./web-push";

/**
 * Sends one push notification to the mobile app, through Expo's push service, which
 * passes it to Apple or Google. Expo holds the app's Apple and Google keys, so any
 * install, self-hosted ones too, can reach the app without keys of its own.
 * Unlike web push, Expo, Apple and Google can read the title and body.
 */

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const EXPO_PUSH_TOKEN = /^ExponentPushToken\[[\w-]+\]$/;

/** A notification still matters for a few hours: a phone that comes online later still gets it. */
const TIME_TO_LIVE_SECONDS = 6 * 60 * 60;

/** Expo's answer for one message. */
interface ExpoPushAnswer {
  data?: { status: "ok" | "error"; message?: string; details?: { error?: string } };
}

export function isAppPushToken(address: string): boolean {
  return EXPO_PUSH_TOKEN.test(address);
}

export async function sendAppPush(token: string, message: { title: string; body: string; ticketId: string | null }): Promise<PushResult> {
  try {
    const response = await fetch(EXPO_PUSH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        to: token,
        title: message.title,
        body: message.body,
        data: { ticketId: message.ticketId },
        sound: "default",
        priority: "high",
        ttl: TIME_TO_LIVE_SECONDS,
      }),
    });
    if (!response.ok) {
      console.error(`Expo's push service answered ${response.status}: ${await response.text()}`);
      return "failed";
    }
    const { data } = (await response.json()) as ExpoPushAnswer;
    if (data?.status === "ok") {
      return "sent";
    }
    if (data?.details?.error === "DeviceNotRegistered") {
      return "gone";
    }
    console.error(`Expo's push service refused a notification: ${data?.message ?? "no reason given"}`);
    return "failed";
  } catch (error) {
    console.error("Elegant Support couldn't send a push notification to the mobile app", error);
    return "failed";
  }
}
