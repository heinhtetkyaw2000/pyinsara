/**
 * Web Push client helper.
 * No-ops unless NEXT_PUBLIC_VAPID_PUBLIC_KEY is configured. Subscribe is
 * only called from the settings toggle (explicit user action). Sending is
 * done server-side by /api/push/send (see src/lib/push-server.ts).
 */

export type PushSubscribeResult =
  | { ok: true }
  | {
      ok: false;
      reason:
        | "not-configured"
        | "unsupported"
        | "permission-denied"
        | "not-ready"
        | "error";
    };

export function isPushConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function subscribeToPush(): Promise<PushSubscribeResult> {
  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!vapidPublicKey) return { ok: false, reason: "not-configured" };
  if (
    typeof window === "undefined" ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  ) {
    return { ok: false, reason: "unsupported" };
  }

  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      return { ok: false, reason: "permission-denied" };
    }

    const registration = await navigator.serviceWorker.register("/sw.js");
    const subscription =
      (await registration.pushManager.getSubscription()) ??
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(
          vapidPublicKey
        ) as BufferSource,
      }));

    const response = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(subscription.toJSON()),
    });
    if (response.status === 501) return { ok: false, reason: "not-ready" };
    if (!response.ok) return { ok: false, reason: "error" };
    return { ok: true };
  } catch {
    return { ok: false, reason: "error" };
  }
}

export async function unsubscribeFromPush(): Promise<PushSubscribeResult> {
  if (!isPushConfigured()) return { ok: false, reason: "not-configured" };
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return { ok: false, reason: "unsupported" };
  }
  try {
    const registration = await navigator.serviceWorker.getRegistration("/sw.js");
    const subscription = await registration?.pushManager.getSubscription();
    if (subscription) {
      await fetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      }).catch(() => null);
      await subscription.unsubscribe();
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: "error" };
  }
}

/** Current toggle state for the settings UI. */
export async function getPushState(): Promise<{
  configured: boolean;
  supported: boolean;
  permission: NotificationPermission | "unsupported";
  subscribed: boolean;
}> {
  const supported =
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;
  if (!supported) {
    return { configured: isPushConfigured(), supported, permission: "unsupported", subscribed: false };
  }
  let subscribed = false;
  try {
    const registration = await navigator.serviceWorker.getRegistration("/sw.js");
    subscribed = Boolean(await registration?.pushManager.getSubscription());
  } catch { /* ignore */ }
  return {
    configured: isPushConfigured(),
    supported,
    permission: Notification.permission,
    subscribed,
  };
}

/**
 * Fire-and-forget push trigger after creating a chat message / order /
 * wallet request. Never throws and never blocks the main flow.
 */
export function triggerPush(
  payload:
    | { kind: "chat"; messageId: string }
    | { kind: "order"; orderId: string }
    | { kind: "wallet-request" }
    | { kind: "wallet-review"; requestId: string }
): void {
  try {
    void fetch("/api/push/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => null);
  } catch { /* ignore */ }
}
