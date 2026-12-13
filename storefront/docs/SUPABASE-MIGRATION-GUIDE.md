# Supabase migration guide

This project includes `supabase/migrations/202612130001_inventory_payment_security.sql`.

## What it changes

- Adds `orders.stock_deducted_at` as an idempotency marker.
- Marks existing confirmed/packing/shipped/delivered orders as already deducted, and deducts stock for legacy paid/pending orders. If an already-paid pending order has invalid items or insufficient stock, the migration aborts and rolls back instead of silently corrupting inventory.
- Moves stock deduction from order confirmation to the transition of `orders.payment_status` to `paid`.
- Deducts stock using each order item's `base_quantity`, grouped by product, with row-level updates that reject insufficient stock.
- Restores stock once when a deducted order is cancelled, or when a payment is refunded before shipment.
- Preserves the existing order status transition rules.
- Removes the duplicate permissive `Customer upload own payment proof` Storage INSERT policy. The retained plural policy checks both the authenticated user's folder and ownership of the order folder.
- Fixes `admin_manage_user`, which previously attempted to insert role `admin` even though `admin_users_role_check` permits only `owner`, `manager`, and `fulfillment`.

## Before applying

1. Make a Supabase database backup / point-in-time recovery checkpoint.
2. Apply this migration to a staging project first.
3. Test a fully wallet-paid order, a manually verified payment-proof order, an insufficient-stock order, cancellation before and after payment, refund before shipment, and a concurrent checkout for the same product.
4. Confirm that COD orders are marked `paid` only when the cash payment has actually been collected. Stock will not be deducted merely because an order is confirmed.
5. Review any migration error mentioning a legacy paid order. The migration deliberately stops if it cannot safely deduct stock for that order; resolve the stock discrepancy before retrying.

## Important limitations

- This migration is generated from the supplied schema/policy/function CSV and has **not** been executed against the live Supabase project.
- Do not apply it to production until staging tests pass and a backup is available.
- The export does not include product catalogue rows. It therefore cannot verify or seed the requested 15 products / 150 variants without inventing product data.
- The app ZIP does not contain Supabase credentials, and no live database changes have been made from this workspace.

## App-wide Realtime refresh (2026-12-13)

Run `supabase/migrations/202612130003_app_wide_realtime.sql` in the Supabase SQL Editor (or apply it with the Supabase CLI). It adds existing public tables to the `supabase_realtime` publication so the app-wide listener can receive row changes. The browser listener refreshes the active route after database changes and re-syncs when the tab becomes visible or the device reconnects. Realtime delivery still depends on the Supabase project being online and the user's RLS permissions.

The app uses the Owl Loader for page/list loading screens. Per-action pending labels and disabled buttons are intentionally retained to prevent duplicate submissions; they are not separate page-loading animations.

## App-wide Realtime refresh (2026-12-13)

Run `supabase/migrations/202612130003_app_wide_realtime.sql` in the Supabase SQL Editor (or apply it with the Supabase CLI). It adds existing public tables to the `supabase_realtime` publication so the app-wide listener can receive row changes. The browser listener refreshes the active route after database changes and re-syncs when the tab becomes visible or the device reconnects. Realtime delivery still depends on the Supabase project being online and the user's RLS permissions.

The app uses the Owl Loader for page/list loading screens. Per-action pending labels and disabled buttons are intentionally retained to prevent duplicate submissions; they are not separate page-loading animations.
