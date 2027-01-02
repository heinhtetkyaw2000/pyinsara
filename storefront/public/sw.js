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
    data: { url: payload.url || (payload.data && payload.data.url) || "/" },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const raw =
    (event.notification.data && event.notification.data.url) || "/";
  // Same-origin only; payloads may carry a relative deep link.
  let targetUrl;
  try {
    const parsed = new URL(raw, self.location.origin);
    targetUrl =
      parsed.origin === self.location.origin
        ? parsed.href
        : self.location.origin + "/";
  } catch {
    targetUrl = self.location.origin + "/";
  }
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (clients) => {
        for (const client of clients) {
          if (new URL(client.url).origin === self.location.origin) {
            // SPA navigate via DeepLinkHandler; fall back to full navigate.
            client.postMessage({ type: "pyinsara-navigate", url: targetUrl });
            await client.focus();
            if (new URL(client.url).href !== targetUrl) {
              try { await client.navigate(targetUrl); } catch {}
            }
            return;
          }
        }
        return self.clients.openWindow(targetUrl);
      })
  );
});
