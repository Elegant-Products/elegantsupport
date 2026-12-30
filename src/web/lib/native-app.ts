/**
 * The desktop and mobile apps ("ElegantSupport Apps" repo) show this dashboard in their own
 * window and add what a browser tab can't do. Each puts `elegantSupportApp` on the
 * window before the page loads; in a browser it isn't there.
 */

/** A notification for the desktop app to show. A test has no ticket. */
export interface AppNotification {
  title: string;
  body: string;
  ticketId: string | null;
}

interface AnyApp {
  /** Which app this is, like "Mac app" or "iPhone app", for the device's label. */
  deviceLabel: string;
  /** The number on the app's icon. */
  setUnreadCount: (count: number) => void;
}

/** Runs while its window is closed, so it shows notifications from the live connection and needs no push. */
export interface DesktopApp extends AnyApp {
  kind: "desktop";
  showNotification: (message: AppNotification) => void;
  /** Opens the computer's own notification settings, where this app can be allowed. */
  openNotificationSettings: () => void;
}

export interface MobilePush {
  permission: NotificationPermission;
  /** The phone's push address, an Expo push token. Null until notifications are allowed. */
  token: string | null;
}

/** How the open menu looks, for the strips above and below the dashboard. Colours are rgb() or rgba(). */
export interface OpenMenu {
  color: string;
  width: number;
  /** What the page beside the menu is dimmed with. */
  backdrop: string;
}

export interface MobileApp extends AnyApp {
  kind: "mobile";
  /** Whether notifications are allowed on this phone. Never asks. */
  readPush: () => Promise<MobilePush>;
  /** Asks to allow notifications if the phone hasn't asked yet. */
  turnOnPush: () => Promise<MobilePush>;
  /** Hands a file to the phone's share sheet, to save it or open it in another app. */
  shareFile: (file: { fileName: string; contentType: string; base64: string }) => void;
  /** Colours the strip behind the phone's clock to match the dashboard. */
  setScheme: (scheme: "light" | "dark") => void;
  /** Carries the open menu into the strips above and below the dashboard. Null when it closes. */
  setOpenMenu: (menu: OpenMenu | null) => void;
}

declare global {
  interface Window {
    elegantSupportApp?: DesktopApp | MobileApp;
  }
}

const nativeApp = window.elegantSupportApp ?? null;

/** Whether this page is open in the desktop or mobile app, not a browser. */
export const isInNativeApp = nativeApp !== null;

/** The desktop app this page is open in, or null. */
export const desktopApp: DesktopApp | null = nativeApp?.kind === "desktop" ? nativeApp : null;

/** The mobile app this page is open in, or null. */
export const mobileApp: MobileApp | null = nativeApp?.kind === "mobile" ? nativeApp : null;

export function setAppUnreadCount(count: number): void {
  nativeApp?.setUnreadCount(count);
}
