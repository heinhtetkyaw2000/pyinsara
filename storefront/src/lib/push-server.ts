import webpush from "web-push";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

/**
 * Server-side Web Push sender.
 *
 * Required Vercel env vars (Production + Preview + Development):
 *   NEXT_PUBLIC_VAPID_PUBLIC_KEY  — public key (also used by the browser)
 *   VAPID_PRIVATE_KEY             — private key, server only, NEVER commit
 *   VAPID_SUBJECT                 — e.g. mailto:you@example.com (optional)
 * Generate a pair once with:  npx web-push generate-vapid-keys
 * Without the keys every send is a silent no-op ({ configured: false }).
 */

export type PushPayload = {
  title: string;
  body: string;
  url: string;
  tag?: string;
};

export function isPushServerConfigured(): boolean {
  return Boolean(
    (process.env.VAPID_PUBLIC_KEY || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) &&
      process.env.VAPID_PRIVATE_KEY
  );
}

function configure(): boolean {
  const publicKey =
    process.env.VAPID_PUBLIC_KEY || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return false;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:admin@pyinsara.vercel.app",
    publicKey,
    privateKey
  );
  return true;
}

export async function sendPushToUsers(
  userIds: string[],
  payload: PushPayload
): Promise<{ configured: boolean; sent: number; removed: number }> {
  const recipients = [...new Set(userIds.filter(Boolean))];
  if (!recipients.length || !configure()) {
    return { configured: isPushServerConfigured(), sent: 0, removed: 0 };
  }

  const admin = getSupabaseAdmin();
  const { data: subs, error } = await admin
    .from("push_subscriptions")
    .select("endpoint,p256dh,auth")
    .in("user_id", recipients);
  if (error || !subs?.length) {
    // Table may not exist yet (P0 SQL not run) — best effort only.
    return { configured: true, sent: 0, removed: 0 };
  }

  const body = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url,
    tag: payload.tag,
    icon: "/pyinsara-logo.jpg",
    badge: "/pyinsara-logo.jpg",
    data: { url: payload.url },
  });

  let sent = 0;
  const dead: string[] = [];
  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          body,
          { TTL: 60 * 60 * 24, urgency: "high" }
        );
        sent += 1;
      } catch (err) {
        const status = (err as { statusCode?: number })?.statusCode;
        if (status === 404 || status === 410) dead.push(sub.endpoint);
      }
    })
  );

  if (dead.length) {
    await admin.from("push_subscriptions").delete().in("endpoint", dead);
  }
  return { configured: true, sent, removed: dead.length };
}

export async function adminUserIds(): Promise<string[]> {
  const { data } = await getSupabaseAdmin()
    .from("admin_users")
    .select("user_id");
  return (data ?? []).map((row) => row.user_id).filter(Boolean);
}
