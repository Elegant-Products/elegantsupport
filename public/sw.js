// Elegant Support's service worker. It shows the push notifications the server sends
// (src/worker/domain/push.ts) and opens the ticket when one is clicked. It caches nothing,
// so the dashboard loads exactly as it does without it.
//
// Every push shows a notification, even while the dashboard is open: Safari stops push
// for a site that receives pushes without showing one.

self.addEventListener("activate", (event) => {
  // Pages open before push was turned on come under this worker straight away, so a click can bring them to the ticket.
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  if (!event.data) {
    return;
  }
  const message = event.data.json();
  event.waitUntil(
    self.registration.showNotification(message.title, {
      body: message.body,
      // One notification per ticket: a newer one replaces the last.
      tag: message.ticketId,
      icon: "/icon-192.png",
      data: { ticketId: message.ticketId },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = `/tickets/${encodeURIComponent(event.notification.data.ticketId)}`;
  event.waitUntil(openTicket(url));
});

/** Brings an open dashboard to the ticket, or opens one. */
async function openTicket(url) {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const client of windows) {
    if (new URL(client.url).origin !== self.location.origin) {
      continue;
    }
    try {
      const focused = await client.focus();
      await focused.navigate(url);
      return;
    } catch {
      // A window this worker can't steer: open a new one below.
    }
  }
  await self.clients.openWindow(url);
}
