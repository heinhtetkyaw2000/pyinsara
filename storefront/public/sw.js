/* Pyinsara service worker — Web Push scaffold only.
 * Deliberately no fetch caching: the app must never serve a stale shell.
 * Push sending (VAPID keys + a sender) is not wired up yet; this worker
 * only receives and displays notifications once subscriptions exist.
 * Payload JSON shape: { title, body, url, icon, badge, tag }.
 */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : "" };
  }

  const title = payload.title || "ပဉ္စရာ";
  const options = {
    body: payload.body || "",
    icon: payload.icon || "/pyinsara-logo.jpg",
    badge: payload.badge || "/pyinsara-logo.jpg",
    tag: payload.tag || undefined,
    data: { url: payload.url || "/" },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if (new URL(client.url).origin === self.location.origin) {
            client.navigate(targetUrl);
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      })
  );
});
