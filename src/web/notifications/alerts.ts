import type { Notification as AppNotification, NotificationDelivery } from "../../shared/types";
import { readDesktopPermission } from "./desktop-permission";

/**
 * What happens when a notification arrives, besides the bell: the sound and
 * the desktop notification, each only when the server's delivery says so.
 */

let audioContext: AudioContext | null = null;

/** Two soft rising notes. Made in the browser, so there is no sound file to load. */
function playChime(): void {
  audioContext ??= new AudioContext();
  const context = audioContext;
  // Browsers start audio paused until the person has clicked something on the page.
  if (context.state === "suspended") {
    void context.resume();
  }
  const notes = [660, 880];
  let startAt = context.currentTime;
  for (const frequency of notes) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(0.15, startAt + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.25);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(startAt);
    oscillator.stop(startAt + 0.3);
    startAt += 0.12;
  }
}

/** A desktop notification that opens the ticket when clicked. Nothing shows if the browser hasn't allowed them. */
function showOnDesktop(notification: AppNotification, onOpen: () => void): void {
  if (readDesktopPermission() !== "granted") {
    return;
  }
  const shown = new Notification(notification.title, { body: notification.body, tag: notification.ticketId });
  shown.onclick = () => {
    window.focus();
    onOpen();
    shown.close();
  };
}

export function alertNotification(notification: AppNotification, delivery: NotificationDelivery, onOpen: () => void): void {
  if (delivery.sound) {
    playChime();
  }
  if (delivery.desktop) {
    showOnDesktop(notification, onOpen);
  }
}
