import { useEffect, useState } from "react";
import type { PushDevice, PushDeviceInput } from "../../shared/types";
import { api } from "../api";
import { desktopApp, mobileApp } from "../lib/native-app";

/**
 * Push notifications on this browser, or in the mobile app: whether it can get them, turning them on
 * (permission, the service worker in public/sw.js, the subscription, saving the
 * device) and off. Which notifications go out as push is chosen per kind in
 * Settings → Notifications; the server sends them (worker/domain/push.ts).
 * The desktop app needs no push: it shows them from the live connection (alerts.ts).
 */

const SERVICE_WORKER_URL = "/sw.js";

/**
 * "needsHomeScreen": an iPhone or iPad gets push only in the app added to its Home
 * Screen, not in a Safari tab. "desktopApp": the app shows them without push.
 */
export type PushSupport = "supported" | "desktopApp" | "needsHomeScreen" | "unsupported";

function isAppleMobile(): boolean {
  const userAgent = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(userAgent)) {
    return true;
  }
  // iPadOS asks for desktop sites, so it says Macintosh; only the touch screen gives it away.
  return userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1;
}

/** Opened as an installed app (from the Dock, taskbar or Home Screen), not in a browser tab. */
function isInstalledApp(): boolean {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || window.matchMedia("(display-mode: standalone)").matches;
}

export function pushSupport(): PushSupport {
  if (desktopApp) {
    return "desktopApp";
  }
  if (mobileApp) {
    return "supported";
  }
  const canPush = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (canPush) {
    return "supported";
  }
  if (isAppleMobile() && !isInstalledApp()) {
    return "needsHomeScreen";
  }
  return "unsupported";
}

function browserName(userAgent: string): string {
  if (userAgent.includes("Edg/")) {
    return "Edge";
  }
  if (userAgent.includes("OPR/")) {
    return "Opera";
  }
  if (userAgent.includes("Firefox/")) {
    return "Firefox";
  }
  if (userAgent.includes("Chrome/") || userAgent.includes("CriOS/")) {
    return "Chrome";
  }
  if (userAgent.includes("Safari/")) {
    return "Safari";
  }
  return "Browser";
}

function systemName(userAgent: string): string {
  if (isAppleMobile()) {
    return userAgent.includes("iPad") || userAgent.includes("Macintosh") ? "iPad" : "iPhone";
  }
  if (userAgent.includes("Android")) {
    return "Android";
  }
  if (userAgent.includes("Windows")) {
    return "Windows";
  }
  if (userAgent.includes("Mac OS X")) {
    return "macOS";
  }
  if (userAgent.includes("Linux")) {
    return "Linux";
  }
  return "";
}

/** Names for this browser and system, like Chrome and macOS, for the device's label. */
export function thisBrowser(): { browser: string; system: string } {
  return { browser: browserName(navigator.userAgent), system: systemName(navigator.userAgent) };
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/** This browser's push subscription, or null while push isn't on here. */
async function currentSubscription(): Promise<PushSubscription | null> {
  if (mobileApp || pushSupport() !== "supported") {
    return null;
  }
  const registration = await navigator.serviceWorker.getRegistration(SERVICE_WORKER_URL);
  if (!registration) {
    return null;
  }
  return registration.pushManager.getSubscription();
}

async function subscribe(): Promise<PushSubscription> {
  await navigator.serviceWorker.register(SERVICE_WORKER_URL);
  const registration = await navigator.serviceWorker.ready;
  const existing = await registration.pushManager.getSubscription();
  if (existing) {
    return existing;
  }
  const publicKey = await api.getPushPublicKey();
  return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromBase64Url(publicKey) });
}

function deviceInput(subscription: PushSubscription, label: string): PushDeviceInput {
  const keys = subscription.toJSON().keys ?? {};
  return { endpoint: subscription.endpoint, p256dh: keys.p256dh ?? "", auth: keys.auth ?? "", label };
}

/**
 * Asks the browser or the phone for permission, then subscribes and saves this device. Answers
 * with the permission; push is on only when it's "granted".
 */
export async function turnOnPush(label: string): Promise<NotificationPermission> {
  if (mobileApp) {
    const push = await mobileApp.turnOnPush();
    if (push.token !== null) {
      await api.registerPushDevice({ endpoint: push.token, p256dh: null, auth: null, label });
    }
    return push.permission;
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return permission;
  }
  const subscription = await subscribe();
  await api.registerPushDevice(deviceInput(subscription, label));
  return permission;
}

/** Forgets the device on the server, and unsubscribes when it's this browser. */
export async function turnOffPush(device: PushDevice): Promise<void> {
  const subscription = await currentSubscription();
  if (subscription && subscription.endpoint === device.endpoint) {
    await subscription.unsubscribe();
  }
  await api.removePushDevice(device.id);
}

export interface PushHere {
  support: PushSupport;
  /** The browser's answer so far; "unsupported" when it can't push at all. */
  permission: NotificationPermission | "unsupported";
  /** This browser's push address, or null while push isn't on here. */
  endpoint: string | null;
  /** Reads it all again, after turning push on or off here. */
  refresh: () => void;
}

interface PushState {
  permission: PushHere["permission"];
  endpoint: string | null;
}

async function readPushState(support: PushSupport): Promise<PushState> {
  if (mobileApp) {
    const push = await mobileApp.readPush();
    return { permission: push.permission, endpoint: push.token };
  }
  if (support !== "supported") {
    return { permission: "unsupported", endpoint: null };
  }
  const subscription = await currentSubscription();
  return { permission: Notification.permission, endpoint: subscription ? subscription.endpoint : null };
}

/** Push on this browser, kept current when the agent changes it in the browser's site settings and comes back. */
export function usePushHere(): PushHere {
  const support = pushSupport();
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("unsupported");
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [readCount, setReadCount] = useState(0);

  useEffect(() => {
    let current = true;
    async function read() {
      const state = await readPushState(support);
      if (!current) {
        return;
      }
      setPermission(state.permission);
      setEndpoint(state.endpoint);
    }
    void read();
    window.addEventListener("focus", read);
    return () => {
      current = false;
      window.removeEventListener("focus", read);
    };
  }, [support, readCount]);

  return { support, permission, endpoint, refresh: () => setReadCount((count) => count + 1) };
}
