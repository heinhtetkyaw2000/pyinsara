/** Resolve a safe in-app deep link from a notification / push payload. */

export type NotificationLike = Record<string, unknown> | null | undefined;

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Only same-origin paths are allowed (no open redirect from a payload). */
export function safeAppPath(raw: unknown): string | null {
  let value = str(raw);
  if (!value) return null;
  // Custom scheme from Android deep links: pyinsara://community/rooms/<id>
  if (value.startsWith("pyinsara://")) {
    value = `/${value.slice("pyinsara://".length).replace(/^\/+/, "")}`;
  }
  try {
    const url = new URL(value, "https://pyinsara.vercel.app");
    if (url.origin !== "https://pyinsara.vercel.app") return null;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

export function notificationUrl(item: NotificationLike): string {
  if (!item) return "/community";
  const data =
    item.data && typeof item.data === "object"
      ? (item.data as Record<string, unknown>)
      : {};
  const direct =
    safeAppPath(item.url) ||
    safeAppPath(item.link) ||
    safeAppPath(item.href) ||
    safeAppPath(data.url) ||
    safeAppPath(data.link);
  if (direct) return direct;

  const roomId = str(item.room_id) || str(data.room_id);
  if (roomId) return `/community/rooms/${encodeURIComponent(roomId)}`;
  const channelId = str(item.channel_id) || str(data.channel_id);
  if (channelId) return `/community/channels/${encodeURIComponent(channelId)}`;
  const orderId = str(item.order_id) || str(data.order_id);
  if (orderId) return `/orders/${encodeURIComponent(orderId)}`;

  const type = `${str(item.type)} ${str(item.kind)}`.toLowerCase();
  if (type.includes("order") || type.includes("wallet") || type.includes("payment"))
    return type.includes("wallet") ? "/wallet" : "/orders";
  if (type.includes("dhamma")) return "/dhamma";
  if (type.includes("channel")) return "/community";
  if (type.includes("call")) return "/community/calls";
  return "/community";
}
