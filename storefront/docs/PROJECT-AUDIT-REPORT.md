# Pyinsara Project — Initial Complete-Archive Audit

**Audit date:** 2026-12-13  
**Input:** `pyinsara-project (1).zip`  
**Scope:** Source archive inspection and safe source-level changes only. The supplied archive does not contain a database schema export or Supabase project configuration, so this is not a verified live-database/security audit.

## Executive summary

The archive is an existing Next.js 15 / React 19 / TypeScript / Supabase application. It contains the shopping, product, cart, checkout, orders, wallet, admin, community, channel, chat, calls, and Dhamma routes. The original `public/pyinsara-logo.jpg` and six Owl reaction images are present. The supplied project notes say the Short Videos feature was intentionally removed; it remains absent from the app routes inspected.

**The project must not be rebuilt from scratch.** The current source already implements meaningful portions of the requested features, including product variants, a local-storage cart, an RPC-based checkout (`place_order_v3`), payment proof upload, wallet requests, points redemption UI, admin screens, and community reactions. Those existing systems have been retained.

A safe completion of the requested inventory/payment/points/RLS work cannot be certified from this ZIP alone: there are no `.sql` migrations, schema dump, RLS policy definitions, Storage policy definitions, or function bodies in the archive. Creating replacement SQL without those definitions risks breaking the user's explicit requirement to preserve the live Supabase schema, policies, and data. No database schema or policies were changed in this patch.

## Archive inventory

- 110 ZIP entries were present at extraction.
- App source: `src/app/**`; shared components: `src/components/**`; Supabase browser client: `src/lib/supabase.ts`.
- Original brand asset: `public/pyinsara-logo.jpg`.
- Owl assets: `public/owls/{angry,funny,love,sad,thanks,wow}.webp`.
- Existing shopping routes: `/`, `/product/[id]`, `/cart`, `/checkout`, `/orders`, `/orders/[id]`, `/orders/[id]/payment`.
- Existing admin routes: dashboard, products, categories, orders, customers, wallet, points, finance, permissions, Dhamma.
- Existing community routes: community, rooms, new chat, channels, friends.
- No SQL or migration files were included.

## Findings by subsystem

| Area | Archive evidence | Audit status |
|---|---|---|
| Product catalog | Home page reads `products`; product detail reads `product_variants` | Present in source; live catalog count and completeness not verifiable |
| Variants / units | Variant fields include `conversion_qty`, `price_mmk`, `is_custom`; product has custom min/max/step fields | Partial implementation; requested 150 variants and all unit conversions are not seeded or verified in archive |
| Custom quantity | Client validates custom min/max/step; defaults to product fields | Client validation exists; authoritative server-side enforcement is unverified |
| Price calculation | Product page calculates `quantity * price_mmk`; checkout recomputes from cart line values | Risk: cart values are browser-controlled; server RPC must re-read prices from trusted DB rows |
| Cart | Stored in `localStorage` under `pyinsara-cart` | Present; browser data is untrusted and must never determine final price/stock |
| Checkout / order | Calls `place_order_v3` RPC with product/variant IDs, quantities, points, wallet, and payment method | RPC use is good architecture, but function body/transaction/locking/idempotency unavailable for inspection |
| Inventory | Product UI compares `base_quantity` with `products.stock_qty` | UI-only check is not concurrency-safe; authoritative deduction and stock unit semantics require DB RPC inspection |
| Payment | Uploads to `payment-proofs`, inserts `payment_proofs`; wallet uses `wallet-proofs`; admin calls `review_wallet_request` | Present in source; Storage policies and payment review function not supplied |
| Wallet | Top-up/withdraw requests, balance and transaction history; top-up proof required | Present; client-side withdrawal balance check is not sufficient without atomic server-side approval |
| Points | Checkout permits points up to product subtotal; admin adjustment uses `admin_adjust_customer_points` | Redemption UI present; earning rule, award timing, and idempotency not verifiable |
| Admin authorization | Admin layout and login call `is_admin()`; permissions page uses `admin_users` | Existing named system retained; actual function and RLS protections not included |
| Google login | Customer and admin OAuth flows use Supabase Google provider | Source present; live provider redirect configuration cannot be tested without project settings |
| Community / calls / Dhamma | Source routes/components and existing RPC calls are present | Preserved; no live integration tests possible |
| Reactions | Component reads DB reaction types and rows; previously rendered all configured reactions inline | Compact inline behavior patched; picker retains available reaction options |
| Loading | Global loading page used an Owl asset but displayed text; several pages had independent text/spinner loaders | Shared Owl-only loader added to global route loading and Wallet initial loading; remaining page-level loading states still need integration |
| Branding | Original logo is used in login and remains in public assets | Preserved; no replacement logo generated |
| Short Videos | No short-video app route found; archive notes document intentional removal | Not added |

## Changes made in this patch

1. Added `src/components/owl-loader.tsx`, using the existing `/owls/love.webp` asset and no loading text.
2. Updated `src/app/loading.tsx` to use the shared Owl-only loader.
3. Updated the Wallet initial loading state to use the same loader.
4. Updated the Owl reaction bar so the compact inline strip shows only reactions with counts greater than zero; the `+` picker still displays the configured reactions.
5. Preserved all existing routes, the original logo, and existing Supabase client configuration.

## Critical security and correctness items still requiring database verification

1. Inspect `place_order_v3` and confirm it locks/validates product and variant rows, re-reads price and conversion values from the database, checks stock in base units, inserts order and items atomically, and prevents duplicate submission.
2. Confirm stock is deducted only after the intended payment state is reached, and that concurrent orders cannot oversell. If payment is manual, payment approval and stock deduction should be one atomic server-side operation with idempotency.
3. Confirm points are awarded only once after an order becomes paid, with a unique idempotency key tied to the order. Verify the requested 500 points per 10,000 MMK and 1 point = 1 MMK in the database function, not only the UI.
4. Confirm point redemption and wallet debit are atomic with order creation, cannot exceed balances, and cannot be replayed.
5. Review RLS for `products`, `product_variants`, `orders`, `order_items`, `payment_proofs`, `wallet_accounts`, `wallet_requests`, `wallet_transactions`, `customer_points`, `point_transactions`, `admin_users`, and all community tables.
6. Review Storage policies for `payment-proofs`, `wallet-proofs`, `dhamma-media`, `community-books`, and `py-community-media`. Customer uploads must be scoped to the authenticated user's own folder/order; only authorized admins should review private proofs.
7. Ensure direct client updates cannot set `orders.payment_status='paid'`, alter wallet balances, award points, or adjust stock. These transitions must be server-authorized.
8. Validate server-side limits and allowed values for custom weights (10.1–10000, step 0.1) and each product's base unit. The supplied source does not define the canonical conversion rules for every listed unit.

## Automated checks

- `npx tsc --noEmit`: **blocked**. The extracted `node_modules` directory is incomplete; TypeScript reports missing `@types/node`, `@types/react`, and `@types/react-dom`.
- `npm ci --ignore-scripts`: did not complete within the execution window; dependencies could not be installed for this run.
- Production build: **not run** because dependencies are unavailable.
- Supabase integration / RLS / Storage / Google OAuth / payment / concurrency tests: **not run**; no Supabase credentials or schema snapshot were supplied. No secrets were read or included in this report.

## Required input for a safe database completion

Provide a schema-only Supabase export (tables, columns, indexes, constraints, triggers, functions/RPC definitions, RLS policies, Storage bucket and policy definitions) with all row data and secrets excluded. The export should include the existing definitions for `place_order_v3`, `is_admin`, `review_wallet_request`, and `admin_adjust_customer_points`. With that source, migrations can be written as additive, compatibility-checked changes rather than guessing or replacing existing systems.

## Release decision

**Not production-ready for the requested full specification based on this archive alone.** The source-level patch is limited and reversible. Do not deploy new SQL or claim payment, inventory, points, or RLS correctness until the missing database definitions have been audited and the integration tests pass.

---

## Supabase schema export follow-up (2026-12-13)

A schema-only CSV export was subsequently supplied. It contains 492 rows across:

- 47 table definitions
- 114 RLS / Storage policies
- 32 function definitions
- 24 triggers
- 167 constraints
- 101 indexes
- 7 Storage buckets

This allowed the following concrete issues to be confirmed:

1. `public.handle_order_stock()` deducted inventory when an order changed from `pending` to `confirmed`, rather than when payment became `paid`.
2. `storage.objects` had two customer INSERT policies for `payment-proofs`; the singular policy checked only the user's first folder segment, while the plural policy also checked ownership of the order folder. Because permissive policies combine with OR semantics, the broader policy weakened the stricter policy.
3. `public.admin_manage_user()` attempted to insert the role `admin`, but `admin_users_role_check` allows only `owner`, `manager`, and `fulfillment`.

### Follow-up changes in this archive

- Added `supabase/migrations/202612130001_inventory_payment_security.sql`.
- The migration adds `orders.stock_deducted_at`, backfills the marker for existing active orders whose stock was deducted by the old trigger, and deducts stock for legacy paid/pending orders that had not yet been deducted. If a legacy paid/pending order has invalid items or insufficient stock, the migration intentionally raises an error and rolls back rather than silently corrupting inventory.
- Replaced the old status-trigger behavior so confirmation no longer deducts stock. New stock deductions occur on the transition to `payment_status='paid'`, using `order_items.base_quantity` and row-level stock checks. Cancellation restores stock once using the marker.
- Removed only the duplicate permissive payment-proof upload policy; retained the stricter policy that checks both the authenticated user's folder and the order ownership.
- Corrected admin creation to use the valid `manager` role.
- Expanded the shared Owl loader to the home, account, orders, payment, Dhamma, and community loading states while retaining existing page content and behavior.

### Verification status after follow-up

- The CSV was inspected and used to generate the migration; no live Supabase project was connected or modified.
- `npm ci --ignore-scripts --no-audit --no-fund` timed out in this environment. TypeScript and production build checks therefore remain blocked by unavailable dependencies.
- The SQL migration has not been executed against staging or production. It must be tested on a database backup/staging project before production deployment.
- Product catalogue rows were not present in the CSV. The requested 15 products / 150 variants cannot be seeded safely without the actual product names, units, prices, conversion values, and opening stock.

**Release status: not yet certified for production.** The source and migration changes are prepared, but live SQL execution, staging tests, build validation, and real product data are still required.
