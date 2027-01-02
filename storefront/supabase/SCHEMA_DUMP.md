# Dumping the live Supabase schema into this repo

Most of Pyinsara's database — tables, RLS policies, RPC functions, triggers,
storage buckets — exists **only in the live Supabase project**, not in this
repository. The migrations in `storefront/supabase/migrations/` only add
columns/tables on top of that unknown base. That means:

- the backend cannot be fully audited or recreated from the repo;
- a fresh Supabase project cannot be bootstrapped from the repo;
- policy/function changes have to be written defensively (guarded
  `to_regclass` checks, restrictive policies) because the current state is
  not visible here.

This document is the exact procedure to fix that. **Status: not done yet —
this file is the placeholder/checklist until someone with Supabase access
runs the steps below and commits the output.**

## What is missing from the repo (audit, 2027-01-02)

The app code references **45 tables** (`.from("…")` in `storefront/src`).
Only these are created by migrations in this repo: `py_community_blocks`,
`py_community_channel_bans`, `py_community_channel_polls`,
`py_community_channel_views`, `py_community_message_hides`,
`py_community_poll_votes`, `py_community_reports`, `py_pos_returns`
(plus, from `202701020001_p0_security.sql`: `admin_recovery_requests`,
`auth_rate_limits`, `push_subscriptions`, `py_community_room_invites`,
`py_idempotency_keys`).

Live-only tables (definition, RLS policies and grants unknown to the repo):

```
admin_users            customer_points        expenses
categories             customer_recovery_requests  order_items
community_books        dhamma_downloads       orders
dhamma_media           payment_proofs         point_settings
point_transactions     product_variants       products
profiles               py_community_call_participants
py_community_call_signals   py_community_calls
py_community_channel_comments   py_community_channel_invites
py_community_channel_members    py_community_channel_posts
py_community_channel_reactions  py_community_channels
py_community_friend_requests    py_community_members
py_community_messages  py_community_notifications
py_community_reaction_types     py_community_rooms
store_settings         wallet_accounts        wallet_requests
wallet_transactions
```

RPC functions the app calls that are **not defined in this repo**:
`is_admin`, `request_customer_recovery`, `review_wallet_request`,
`pyinsara_pos_create_sale`, `admin_adjust_customer_points`,
`admin_update_coin_rate`, `py_community_create_direct_chat`,
`py_community_lookup_qr_user`, `py_community_send_friend_request`,
`py_community_respond_friend_request`, `py_community_start_call`,
`py_community_remove_channel_member`, `py_community_set_channel_admin`,
`py_community_create_channel_invite`, `py_community_accept_channel_invite`,
`py_community_revoke_channel_invite`.
(Defined in repo: `py_wallet_transfer`, `py_wallet_adjust`,
`pyinsara_customer_order_action`, `admin_manage_user`, the stock triggers,
and the P0 helpers/RPCs in `202701020001_p0_security.sql`.)

Storage buckets the app uses, none defined in the repo:
`community-books`, `dhamma-media`, `payment-proofs`, `py-community-media`,
`wallet-proofs` — including their public/private setting and storage RLS
policies.

Also not in the repo: realtime publication membership
(`supabase_realtime`), extensions in use, auth settings/triggers on
`auth.users` (e.g. whatever creates `profiles` rows and `customer_code`),
and any cron jobs.

## Option A — Supabase CLI (preferred)

Prerequisites: [Supabase CLI](https://supabase.com/docs/guides/cli)
installed, and the project ref + database password from the Supabase
dashboard (Project Settings → General / Database). Never commit the
password or the service-role key.

```bash
cd storefront

# 1. Link to the live project (prompts for the database password)
supabase link --project-ref <PROJECT_REF>

# 2. Dump the public schema (tables, policies, functions, triggers, grants)
supabase db dump --schema public -f supabase/schema_public.sql

# 3. Dump storage + auth-adjacent objects the app depends on
supabase db dump --schema storage -f supabase/schema_storage.sql
```

`supabase db dump` produces schema only (no row data) by default. Do **not**
add `--data-only` dumps of user tables to the repo.

Then capture the pieces `db dump` does not cover, in the dashboard SQL
editor (or `psql` with the connection string from Project Settings →
Database), saving output into `supabase/schema_extras.sql`:

```sql
-- Buckets (id, public/private, size/type limits)
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets order by id;

-- Extensions
select extname, extversion from pg_extension order by extname;

-- Realtime publication membership
select schemaname, tablename from pg_publication_tables
where pubname = 'supabase_realtime' order by tablename;

-- Triggers on auth.users (profile creation etc.) — definitions only
select tgname, pg_get_triggerdef(oid) from pg_trigger
where tgrelid = 'auth.users'::regclass and not tgisinternal;
```

## Option B — Dashboard only (no CLI)

1. Supabase dashboard → **Database → Schema Visualizer / Tables**: confirm
   the table list above; note any table the app does not reference.
2. **SQL Editor**: run the queries below and save each result as SQL into
   `storefront/supabase/schema_public.sql`:
   - Policies: `select * from pg_policies where schemaname = 'public';`
     (then rewrite as `CREATE POLICY` statements, or keep the raw output
     clearly labelled as a snapshot).
   - Functions: `select pg_get_functiondef(oid) from pg_proc
     where pronamespace = 'public'::regnamespace;`
   - Table DDL is not directly available in the dashboard; the CLI dump
     (Option A) is strongly preferred for this reason.
3. **Storage**: note each bucket's public/private setting and its policies
   (Storage → Policies), plus the bucket query from Option A step 3.
4. **Authentication → Settings/Providers**: note enabled providers and any
   custom settings the app relies on (do not record secrets).

## Before committing a dump

- [ ] Search the dump for secrets: service-role keys, passwords, API keys
      hardcoded in function bodies, `store_settings` seed values with
      account numbers. Redact/replace with placeholders.
- [ ] Confirm it contains schema only — no customer rows, phone numbers,
      or order data.
- [ ] Add a header comment with the dump date and project ref (ref only,
      no password).
- [ ] Update this file: mark the dump done, date it, and delete the
      "missing" lists that the dump now covers.
- [ ] From then on, every schema change goes in as a new migration file
      in `supabase/migrations/` **and** is run in the SQL editor — never
      edit the live schema without a matching migration.

## Placeholder note

Until the dump lands, treat every live-only table/policy/RPC listed above
as unverified: write migrations defensively (idempotent, `to_regclass`
guards, restrictive rather than permissive policies), and have the app
degrade gracefully when a table/column/RPC is absent.
