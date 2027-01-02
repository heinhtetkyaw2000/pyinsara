# Push notifications (Web Push) setup

Code is ready; it stays a silent no-op until VAPID keys are set in Vercel
and the `push_subscriptions` table exists (P0 SQL
`supabase/migrations/202701020001_p0_security.sql`).

## 1. Generate VAPID keys (once)

```bash
npx web-push generate-vapid-keys
```

Keep the private key secret — never commit it to GitHub.

## 2. Vercel env vars

Vercel → pyinsara project → Settings → Environment Variables.
Add for Production (and Preview/Development if wanted), then Redeploy:

| Name | Value |
|---|---|
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | public key from step 1 |
| `VAPID_PRIVATE_KEY` | private key from step 1 |
| `VAPID_SUBJECT` | `mailto:<your email>` (optional) |

`NEXT_PUBLIC_...` is baked in at build time, so a redeploy is required
after adding/changing it.

## 3. User opt-in

Each user opens Community → ⚙️ ဆက်တင် → 🔔 ဖုန်း အသိပေးချက် and allows
the browser permission. The subscription is stored in `push_subscriptions`.

Triggers: new chat/group message (muted rooms skipped), new order
(→ admins), wallet request (→ admins), wallet review (→ customer).
Tapping a notification deep-links to the chat/order/wallet.

## Limits

- Web Push works in Chrome/Android browsers and installed PWAs. Inside
  the Capacitor APK WebView, PushManager is usually unavailable, so the
  toggle will report unsupported there; true APK push needs FCM
  (@capacitor/push-notifications + google-services.json + a new APK).
- Dhamma audio/video uses the Media Session API, so the phone
  notification shade / lock screen shows title + play/pause/seek while
  playing (YouTube embeds: metadata only, controls stay in the player).
