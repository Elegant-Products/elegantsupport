import type { Notification, NotificationDelivery } from "../../shared/types";
import { desktopApp } from "../lib/native-app";

/**
 * What happens in the open dashboard when a notification arrives, besides the
 * bell: the sound, when the server's delivery says so. Notifications outside the
 * dashboard are push notifications, which the server sends (worker/domain/push.ts).
 * The desktop app gets no push, so there the ones meant for push are shown from here.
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

export function alertNotification(notification: Notification, delivery: NotificationDelivery): void {
  if (delivery.sound) {
    playChime();
  }
  if (delivery.push && desktopApp) {
    const { title, body, ticketId } = notification;
    desktopApp.showNotification({ title, body, ticketId });
  }
}
