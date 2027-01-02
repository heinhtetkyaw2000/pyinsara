-- ============================================================================
-- P0 security hardening (2027-01-02)
-- Run in the Supabase SQL Editor. Idempotent / safe to re-run.
--
-- WHAT THIS DOES
--   1. Channel helper functions (SECURITY DEFINER) + RESTRICTIVE RLS policies
--      that narrow the existing permissive policies on channel bans, polls,
--      poll votes, channel views, channels, channel posts, channel members
--      and room members. Restrictive policies only ever REMOVE access; they
--      cannot grant access where no permissive policy exists.
--   2. py_community_join_channel RPC (the supported way to join a channel;
--      direct INSERT into py_community_channel_members is restricted to the
--      channel owner creating their own row, or a channel admin adding
--      someone).
--   3. Room invite links: py_community_room_invites (only a SHA-256 hash of
--      the code is stored) + create / accept / revoke RPCs. Direct INSERT
--      into py_community_members is restricted to the room creator creating
--      their owner row, or a group admin adding a member; everyone else
--      joins through an invite.
--   4. admin_recovery_requests table + request_admin_recovery RPC
--      (always returns true so callers cannot probe which phones are admins).
--   5. auth_rate_limits + py_rate_limit_hit RPC (service-role only), used by
--      the Next.js auth API routes.
--   6. push_subscriptions (own-row RLS) for Web Push.
--   7. Idempotency: py_idempotency_keys + idempotency columns / unique
--      partial indexes on orders, py_pos_returns, wallet_requests,
--      payment_proofs, wallet_transactions.
--
-- CAVEATS / ORDER OF OPERATIONS
--   * Frontend degrades gracefully BEFORE this SQL runs: rate limiting fails
--     open, push subscribe returns 501, recovery still uses the existing
--     request_customer_recovery RPC. Nothing in the app requires this file.
--   * AFTER this SQL runs, direct client INSERTs that used to join a channel
--     (role='subscriber' self-insert) or join a group by room id will be
--     rejected by the restrictive policies. The frontend must call
--     py_community_join_channel / py_community_accept_room_invite instead.
--     Deploy that frontend change together with (or before) running this.
--   * Several tables (py_community_channels, py_community_channel_members,
--     py_community_channel_posts, py_community_rooms, py_community_members,
--     orders, wallet_*, payment_proofs) live only in the live Supabase
--     project, not in this repo (see storefront/supabase/SCHEMA_DUMP.md).
--     Every block touching them is guarded with to_regclass checks, and
--     unique-index creation is wrapped so pre-existing duplicate rows raise
--     a NOTICE instead of aborting the whole migration. READ THE NOTICES:
--     a skipped unique index means duplicates must be cleaned up by hand
--     and this file re-run.
--   * Column assumptions (evidenced by app code): channels.visibility in
--     ('public','private'), channels.owner_id, channels.join_approval,
--     channel_members.role in ('owner','admin','subscriber'),
--     channel_members.status null/'active' = active member ('pending' =
--     awaiting join approval), channel_posts.scheduled_at / is_deleted /
--     author_id, rooms.room_type in ('direct','group'), rooms.created_by,
--     members.role in ('owner','admin','member'),
--     payment_proofs.status = 'pending_verification' for a pending proof.
--     Missing columns among status/scheduled_at/join_approval/is_deleted are
--     added below when their table exists.
--   * public.is_admin() must already exist (it does in the live project).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 0) Ensure columns the helpers rely on (only where the table exists)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.py_community_channel_members') IS NOT NULL THEN
    ALTER TABLE public.py_community_channel_members
      ADD COLUMN IF NOT EXISTS status text DEFAULT 'active';
  END IF;
  IF to_regclass('public.py_community_channels') IS NOT NULL THEN
    ALTER TABLE public.py_community_channels
      ADD COLUMN IF NOT EXISTS join_approval boolean DEFAULT false;
  END IF;
  IF to_regclass('public.py_community_channel_posts') IS NOT NULL THEN
    ALTER TABLE public.py_community_channel_posts
      ADD COLUMN IF NOT EXISTS scheduled_at timestamptz;
    ALTER TABLE public.py_community_channel_posts
      ADD COLUMN IF NOT EXISTS is_deleted boolean DEFAULT false;
  END IF;
  IF to_regclass('public.py_community_members') IS NOT NULL THEN
    ALTER TABLE public.py_community_members
      ADD COLUMN IF NOT EXISTS role text DEFAULT 'member';
  END IF;
  IF to_regclass('public.py_community_rooms') IS NOT NULL THEN
    ALTER TABLE public.py_community_rooms
      ADD COLUMN IF NOT EXISTS is_active boolean DEFAULT true;
  END IF;
  IF to_regclass('public.py_community_channels') IS NOT NULL THEN
    ALTER TABLE public.py_community_channels
      ADD COLUMN IF NOT EXISTS is_active boolean DEFAULT true;
  END IF;
END $$;

-- Phase-3 tables, recreated with the same shape if that migration was never
-- run, so the helpers/policies below always have something to attach to.
CREATE TABLE IF NOT EXISTS public.py_community_channel_bans (
  channel_id uuid NOT NULL,
  user_id uuid NOT NULL,
  banned_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (channel_id, user_id)
);
CREATE TABLE IF NOT EXISTS public.py_community_channel_polls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL,
  post_id uuid,
  question text NOT NULL,
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.py_community_poll_votes (
  poll_id uuid NOT NULL REFERENCES public.py_community_channel_polls (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  option_index int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (poll_id, user_id)
);
CREATE TABLE IF NOT EXISTS public.py_community_channel_views (
  channel_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  viewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (channel_id, user_id)
);
ALTER TABLE public.py_community_channel_bans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.py_community_channel_polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.py_community_poll_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.py_community_channel_views ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 1) Channel helpers (SECURITY DEFINER so policy checks do not recurse into
--    RLS on the membership tables; search_path pinned).
--    Member status NULL counts as 'active' (rows predating the column).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.py_channel_is_banned(
  p_channel_id uuid,
  p_user_id uuid DEFAULT auth.uid()
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_user_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.py_community_channel_bans b
    WHERE b.channel_id = p_channel_id AND b.user_id = p_user_id
  );
$$;

CREATE OR REPLACE FUNCTION public.py_channel_is_owner(
  p_channel_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_user_id IS NULL OR to_regclass('public.py_community_channels') IS NULL THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.py_community_channels c
    WHERE c.id = p_channel_id AND c.owner_id = p_user_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.py_channel_is_active_member(
  p_channel_id uuid,
  p_user_id uuid DEFAULT auth.uid()
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_user_id IS NULL OR to_regclass('public.py_community_channel_members') IS NULL THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.py_community_channel_members m
    WHERE m.channel_id = p_channel_id
      AND m.user_id = p_user_id
      AND coalesce(m.status, 'active') = 'active'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.py_channel_is_admin(
  p_channel_id uuid,
  p_user_id uuid DEFAULT auth.uid()
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_user_id IS NULL THEN
    RETURN false;
  END IF;
  -- Channel owner is always an admin of their channel.
  IF to_regclass('public.py_community_channels') IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.py_community_channels c
    WHERE c.id = p_channel_id AND c.owner_id = p_user_id
  ) THEN
    RETURN true;
  END IF;
  IF to_regclass('public.py_community_channel_members') IS NULL THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.py_community_channel_members m
    WHERE m.channel_id = p_channel_id
      AND m.user_id = p_user_id
      AND m.role IN ('owner', 'admin')
      AND coalesce(m.status, 'active') = 'active'
  );
END;
$$;

-- Can the user see this channel at all? Public, or owner / active member;
-- never when banned. (App admins are deliberately not special-cased here.)
CREATE OR REPLACE FUNCTION public.py_channel_can_view(
  p_channel_id uuid,
  p_user_id uuid DEFAULT auth.uid()
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_visibility text;
  v_owner_id uuid;
BEGIN
  IF p_user_id IS NULL OR to_regclass('public.py_community_channels') IS NULL THEN
    RETURN false;
  END IF;
  SELECT c.visibility, c.owner_id INTO v_visibility, v_owner_id
  FROM public.py_community_channels c
  WHERE c.id = p_channel_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF public.py_channel_is_banned(p_channel_id, p_user_id) THEN
    RETURN false;
  END IF;
  RETURN coalesce(v_visibility, 'public') = 'public'
      OR v_owner_id = p_user_id
      OR public.py_channel_is_active_member(p_channel_id, p_user_id);
END;
$$;

-- Can the user see this post? Channel must be viewable; scheduled posts are
-- hidden until due and deleted posts stay hidden, except for the author and
-- channel admins (so they can manage their own scheduled/deleted posts).
CREATE OR REPLACE FUNCTION public.py_channel_post_visible(
  p_post_id uuid,
  p_user_id uuid DEFAULT auth.uid()
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_channel_id uuid;
  v_author_id uuid;
  v_scheduled_at timestamptz;
  v_is_deleted boolean;
BEGIN
  IF p_user_id IS NULL OR to_regclass('public.py_community_channel_posts') IS NULL THEN
    RETURN false;
  END IF;
  SELECT p.channel_id, p.author_id, p.scheduled_at, coalesce(p.is_deleted, false)
    INTO v_channel_id, v_author_id, v_scheduled_at, v_is_deleted
  FROM public.py_community_channel_posts p
  WHERE p.id = p_post_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF NOT public.py_channel_can_view(v_channel_id, p_user_id) THEN
    RETURN false;
  END IF;
  IF v_author_id = p_user_id OR public.py_channel_is_admin(v_channel_id, p_user_id) THEN
    RETURN true;
  END IF;
  RETURN NOT v_is_deleted
     AND (v_scheduled_at IS NULL OR v_scheduled_at <= now());
END;
$$;

REVOKE ALL ON FUNCTION public.py_channel_is_banned(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.py_channel_is_owner(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.py_channel_is_active_member(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.py_channel_is_admin(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.py_channel_can_view(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.py_channel_post_visible(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.py_channel_is_banned(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.py_channel_is_owner(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.py_channel_is_active_member(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.py_channel_is_admin(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.py_channel_can_view(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.py_channel_post_visible(uuid, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2) RESTRICTIVE policies
-- ----------------------------------------------------------------------------

-- 2a) Channel bans: only channel admins may ban/unban, never themselves and
--     never the channel owner. A ban row is visible to the banned user, to
--     channel admins, and to app admins.
DROP POLICY IF EXISTS "p0 bans select restrictive" ON public.py_community_channel_bans;
CREATE POLICY "p0 bans select restrictive" ON public.py_community_channel_bans
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.py_channel_is_admin(channel_id, auth.uid())
    OR public.is_admin()
  );
DROP POLICY IF EXISTS "p0 bans insert restrictive" ON public.py_community_channel_bans;
CREATE POLICY "p0 bans insert restrictive" ON public.py_community_channel_bans
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    public.py_channel_is_admin(channel_id, auth.uid())
    AND user_id <> auth.uid()
    AND (banned_by IS NULL OR banned_by = auth.uid())
    AND NOT public.py_channel_is_owner(channel_id, user_id)
  );
DROP POLICY IF EXISTS "p0 bans update restrictive" ON public.py_community_channel_bans;
CREATE POLICY "p0 bans update restrictive" ON public.py_community_channel_bans
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.py_channel_is_admin(channel_id, auth.uid()))
  WITH CHECK (
    public.py_channel_is_admin(channel_id, auth.uid())
    AND user_id <> auth.uid()
    AND NOT public.py_channel_is_owner(channel_id, user_id)
  );
DROP POLICY IF EXISTS "p0 bans delete restrictive" ON public.py_community_channel_bans;
CREATE POLICY "p0 bans delete restrictive" ON public.py_community_channel_bans
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.py_channel_is_admin(channel_id, auth.uid()));

-- 2b) Polls and votes are only visible inside channels the user can view.
DROP POLICY IF EXISTS "p0 polls select restrictive" ON public.py_community_channel_polls;
CREATE POLICY "p0 polls select restrictive" ON public.py_community_channel_polls
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.py_channel_can_view(channel_id, auth.uid()));
DROP POLICY IF EXISTS "p0 poll votes select restrictive" ON public.py_community_poll_votes;
CREATE POLICY "p0 poll votes select restrictive" ON public.py_community_poll_votes
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.py_community_channel_polls p
    WHERE p.id = poll_id
      AND public.py_channel_can_view(p.channel_id, auth.uid())
  ));

-- 2c) Channel views (analytics): own row, channel admins, app admins.
DROP POLICY IF EXISTS "p0 channel views select restrictive" ON public.py_community_channel_views;
CREATE POLICY "p0 channel views select restrictive" ON public.py_community_channel_views
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.py_channel_is_admin(channel_id, auth.uid())
    OR public.is_admin()
  );

-- 2d) Channels / posts / channel members / room members live only in the
--     live project, so these are guarded.
DO $$
BEGIN
  IF to_regclass('public.py_community_channels') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "p0 channels select restrictive" ON public.py_community_channels';
    EXECUTE $pol$
      CREATE POLICY "p0 channels select restrictive" ON public.py_community_channels
        AS RESTRICTIVE FOR SELECT TO authenticated
        USING (public.py_channel_can_view(id, auth.uid()))
    $pol$;
  ELSE
    RAISE NOTICE 'py_community_channels missing: channels select policy skipped';
  END IF;

  IF to_regclass('public.py_community_channel_posts') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "p0 channel posts select restrictive" ON public.py_community_channel_posts';
    EXECUTE $pol$
      CREATE POLICY "p0 channel posts select restrictive" ON public.py_community_channel_posts
        AS RESTRICTIVE FOR SELECT TO authenticated
        USING (public.py_channel_post_visible(id, auth.uid()))
    $pol$;
  ELSE
    RAISE NOTICE 'py_community_channel_posts missing: posts select policy skipped';
  END IF;

  -- Direct member INSERT: channel owner creating their own row, or a channel
  -- admin adding someone (never a banned user; only the channel owner may
  -- hold role 'owner'). Everyone else joins via py_community_join_channel.
  IF to_regclass('public.py_community_channel_members') IS NOT NULL
     AND to_regclass('public.py_community_channels') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "p0 channel members insert restrictive" ON public.py_community_channel_members';
    EXECUTE $pol$
      CREATE POLICY "p0 channel members insert restrictive" ON public.py_community_channel_members
        AS RESTRICTIVE FOR INSERT TO authenticated
        WITH CHECK (
          NOT public.py_channel_is_banned(channel_id, user_id)
          AND (
            (
              user_id = auth.uid()
              AND EXISTS (
                SELECT 1 FROM public.py_community_channels c
                WHERE c.id = channel_id AND c.owner_id = auth.uid()
              )
            )
            OR (
              public.py_channel_is_admin(channel_id, auth.uid())
              AND coalesce(role, 'subscriber') <> 'owner'
            )
          )
        )
    $pol$;
  ELSE
    RAISE NOTICE 'channel members/channels missing: channel members insert policy skipped';
  END IF;

  -- Direct room-member INSERT: room creator creating their owner row, or a
  -- group admin (creator / owner / admin member) adding someone to a group
  -- (never with role 'owner'). Everyone else joins via a room invite.
  -- Direct chats are created by the py_community_create_direct_chat RPC
  -- (SECURITY DEFINER), which bypasses RLS and is unaffected.
  IF to_regclass('public.py_community_members') IS NOT NULL
     AND to_regclass('public.py_community_rooms') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "p0 room members insert restrictive" ON public.py_community_members';
    EXECUTE $pol$
      CREATE POLICY "p0 room members insert restrictive" ON public.py_community_members
        AS RESTRICTIVE FOR INSERT TO authenticated
        WITH CHECK (
          (
            user_id = auth.uid()
            AND coalesce(role, 'member') = 'owner'
            AND EXISTS (
              SELECT 1 FROM public.py_community_rooms r
              WHERE r.id = room_id AND r.created_by = auth.uid()
            )
          )
          OR (
            coalesce(role, 'member') IN ('member', 'admin')
            AND EXISTS (
              SELECT 1 FROM public.py_community_rooms r
              WHERE r.id = room_id
                AND r.room_type = 'group'
                AND (
                  r.created_by = auth.uid()
                  OR EXISTS (
                    SELECT 1 FROM public.py_community_members m
                    WHERE m.room_id = r.id
                      AND m.user_id = auth.uid()
                      AND m.role IN ('owner', 'admin')
                  )
                )
            )
          )
        )
    $pol$;
  ELSE
    RAISE NOTICE 'room members/rooms missing: room members insert policy skipped';
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 3) Join a channel (SECURITY DEFINER; the only self-join path)
--    Returns jsonb: {"status": "active" | "pending" | "already_member"}.
--    Private channels without join approval cannot be self-joined.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.py_community_join_channel(p_channel_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_visibility text;
  v_join_approval boolean;
  v_existing_status text;
  v_new_status text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  SELECT c.visibility, coalesce(c.join_approval, false)
    INTO v_visibility, v_join_approval
  FROM public.py_community_channels c
  WHERE c.id = p_channel_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'channel not found';
  END IF;
  IF public.py_channel_is_banned(p_channel_id, v_uid) THEN
    RAISE EXCEPTION 'banned from this channel';
  END IF;

  SELECT coalesce(m.status, 'active') INTO v_existing_status
  FROM public.py_community_channel_members m
  WHERE m.channel_id = p_channel_id AND m.user_id = v_uid;
  IF FOUND THEN
    RETURN jsonb_build_object('status', 'already_member', 'member_status', v_existing_status);
  END IF;

  IF coalesce(v_visibility, 'public') = 'private' AND NOT v_join_approval THEN
    RAISE EXCEPTION 'private channel: invite required';
  END IF;

  v_new_status := CASE WHEN v_join_approval THEN 'pending' ELSE 'active' END;
  INSERT INTO public.py_community_channel_members (channel_id, user_id, role, status)
  VALUES (p_channel_id, v_uid, 'subscriber', v_new_status)
  ON CONFLICT DO NOTHING;
  RETURN jsonb_build_object('status', v_new_status, 'member_status', v_new_status);
END;
$$;
REVOKE ALL ON FUNCTION public.py_community_join_channel(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.py_community_join_channel(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 4) Room invites (group rooms only). Only the SHA-256 hash of the code is
--    stored; the plaintext code is returned once by the create RPC.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.py_community_room_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL,
  code_hash text NOT NULL UNIQUE,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  expires_at timestamptz,
  max_uses int NOT NULL DEFAULT 1 CHECK (max_uses > 0),
  used_count int NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.py_community_room_invites ENABLE ROW LEVEL SECURITY;
-- No direct INSERT/UPDATE/DELETE policies: writes go through the RPCs below.
-- Room creator / group admins may list invites (hashes only, never codes).
DROP POLICY IF EXISTS "room invites select admin" ON public.py_community_room_invites;
DO $$
BEGIN
  IF to_regclass('public.py_community_rooms') IS NOT NULL
     AND to_regclass('public.py_community_members') IS NOT NULL THEN
    EXECUTE $pol$
      CREATE POLICY "room invites select admin" ON public.py_community_room_invites
        FOR SELECT TO authenticated
        USING (EXISTS (
          SELECT 1 FROM public.py_community_rooms r
          WHERE r.id = room_id
            AND (
              r.created_by = auth.uid()
              OR EXISTS (
                SELECT 1 FROM public.py_community_members m
                WHERE m.room_id = r.id
                  AND m.user_id = auth.uid()
                  AND m.role IN ('owner', 'admin')
              )
            )
        ))
    $pol$;
  END IF;
END $$;
GRANT SELECT ON public.py_community_room_invites TO authenticated;

-- Internal: is the caller allowed to manage invites for this room?
CREATE OR REPLACE FUNCTION public.py_room_is_admin(
  p_room_id uuid,
  p_user_id uuid DEFAULT auth.uid()
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_user_id IS NULL
     OR to_regclass('public.py_community_rooms') IS NULL
     OR to_regclass('public.py_community_members') IS NULL THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.py_community_rooms r
    WHERE r.id = p_room_id
      AND (
        r.created_by = p_user_id
        OR EXISTS (
          SELECT 1 FROM public.py_community_members m
          WHERE m.room_id = r.id
            AND m.user_id = p_user_id
            AND m.role IN ('owner', 'admin')
        )
      )
  );
END;
$$;
REVOKE ALL ON FUNCTION public.py_room_is_admin(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.py_room_is_admin(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.py_community_create_room_invite(
  p_room_id uuid,
  p_expires_hours int DEFAULT 72,
  p_max_uses int DEFAULT 1
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_room_type text;
  v_code text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  SELECT r.room_type INTO v_room_type
  FROM public.py_community_rooms r WHERE r.id = p_room_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'room not found';
  END IF;
  IF v_room_type <> 'group' THEN
    RAISE EXCEPTION 'invites are only for group rooms';
  END IF;
  IF NOT public.py_room_is_admin(p_room_id, v_uid) THEN
    RAISE EXCEPTION 'only group admins can create invites';
  END IF;

  -- 144 bits of entropy, URL-safe. Only its hash is stored.
  v_code := rtrim(translate(encode(gen_random_bytes(18), 'base64'), '+/', '-_'), '=');
  INSERT INTO public.py_community_room_invites
    (room_id, code_hash, created_by, expires_at, max_uses)
  VALUES (
    p_room_id,
    encode(digest(v_code, 'sha256'), 'hex'),
    v_uid,
    CASE WHEN p_expires_hours IS NULL OR p_expires_hours <= 0
         THEN NULL
         ELSE now() + make_interval(hours => p_expires_hours) END,
    greatest(coalesce(p_max_uses, 1), 1)
  );
  RETURN v_code;
END;
$$;
REVOKE ALL ON FUNCTION public.py_community_create_room_invite(uuid, int, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.py_community_create_room_invite(uuid, int, int) TO authenticated;

CREATE OR REPLACE FUNCTION public.py_community_accept_room_invite(p_code text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_invite public.py_community_room_invites%ROWTYPE;
  v_room_type text;
  v_is_active boolean;
  v_inserted int;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  IF p_code IS NULL OR btrim(p_code) = '' THEN
    RAISE EXCEPTION 'invalid invite code';
  END IF;

  SELECT * INTO v_invite
  FROM public.py_community_room_invites i
  WHERE i.code_hash = encode(digest(btrim(p_code), 'sha256'), 'hex')
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'invalid invite code';
  END IF;
  IF v_invite.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'invite revoked';
  END IF;
  IF v_invite.expires_at IS NOT NULL AND v_invite.expires_at <= now() THEN
    RAISE EXCEPTION 'invite expired';
  END IF;
  IF v_invite.used_count >= v_invite.max_uses THEN
    RAISE EXCEPTION 'invite already used';
  END IF;

  SELECT r.room_type, coalesce(r.is_active, true)
    INTO v_room_type, v_is_active
  FROM public.py_community_rooms r WHERE r.id = v_invite.room_id;
  IF NOT FOUND OR v_room_type <> 'group' OR NOT v_is_active THEN
    RAISE EXCEPTION 'room not available';
  END IF;

  -- Already a member: succeed without consuming a use.
  IF EXISTS (
    SELECT 1 FROM public.py_community_members m
    WHERE m.room_id = v_invite.room_id AND m.user_id = v_uid
  ) THEN
    RETURN v_invite.room_id;
  END IF;

  INSERT INTO public.py_community_members (room_id, user_id, role)
  VALUES (v_invite.room_id, v_uid, 'member')
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted > 0 THEN
    UPDATE public.py_community_room_invites
    SET used_count = used_count + 1
    WHERE id = v_invite.id;
  END IF;
  RETURN v_invite.room_id;
END;
$$;
REVOKE ALL ON FUNCTION public.py_community_accept_room_invite(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.py_community_accept_room_invite(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.py_community_revoke_room_invite(p_invite_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_room_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  SELECT i.room_id INTO v_room_id
  FROM public.py_community_room_invites i WHERE i.id = p_invite_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF NOT public.py_room_is_admin(v_room_id, v_uid) THEN
    RAISE EXCEPTION 'only group admins can revoke invites';
  END IF;
  UPDATE public.py_community_room_invites
  SET revoked_at = coalesce(revoked_at, now())
  WHERE id = p_invite_id;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.py_community_revoke_room_invite(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.py_community_revoke_room_invite(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5) Admin recovery requests
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_recovery_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  admin_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);
ALTER TABLE public.admin_recovery_requests
  ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending';
ALTER TABLE public.admin_recovery_requests
  ADD COLUMN IF NOT EXISTS admin_note text;
ALTER TABLE public.admin_recovery_requests
  ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now();
ALTER TABLE public.admin_recovery_requests
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;
ALTER TABLE public.admin_recovery_requests ENABLE ROW LEVEL SECURITY;

-- Only app admins can read/review. Direct INSERT is blocked outright
-- (restrictive false) so requests can only arrive via the RPC below, even
-- if an older permissive insert policy is still present.
DROP POLICY IF EXISTS "p0 admin recovery select" ON public.admin_recovery_requests;
CREATE POLICY "p0 admin recovery select" ON public.admin_recovery_requests
  FOR SELECT TO authenticated USING (public.is_admin());
DROP POLICY IF EXISTS "p0 admin recovery update" ON public.admin_recovery_requests;
CREATE POLICY "p0 admin recovery update" ON public.admin_recovery_requests
  FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "p0 admin recovery insert restrictive" ON public.admin_recovery_requests;
CREATE POLICY "p0 admin recovery insert restrictive" ON public.admin_recovery_requests
  AS RESTRICTIVE FOR INSERT TO anon, authenticated WITH CHECK (false);
DROP POLICY IF EXISTS "p0 admin recovery delete restrictive" ON public.admin_recovery_requests;
CREATE POLICY "p0 admin recovery delete restrictive" ON public.admin_recovery_requests
  AS RESTRICTIVE FOR DELETE TO authenticated USING (public.is_admin());
GRANT SELECT, UPDATE ON public.admin_recovery_requests TO authenticated;

-- At most one pending request per phone. Guarded: pre-existing duplicates
-- produce a NOTICE instead of aborting the migration.
DO $$
BEGIN
  CREATE UNIQUE INDEX IF NOT EXISTS admin_recovery_requests_one_pending_idx
    ON public.admin_recovery_requests (phone)
    WHERE status = 'pending';
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'admin_recovery_requests dedupe index skipped (%): clean duplicate pending rows and re-run', SQLERRM;
END $$;

-- Always returns true (anti-enumeration): a row is only recorded when the
-- phone belongs to an actual admin account, and duplicate pending requests
-- are silently absorbed.
CREATE OR REPLACE FUNCTION public.request_admin_recovery(p_phone text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_is_admin_phone boolean := false;
BEGIN
  IF length(v_phone) < 7 THEN
    RETURN true;
  END IF;
  IF to_regclass('public.profiles') IS NOT NULL
     AND to_regclass('public.admin_users') IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.profiles p
      JOIN public.admin_users a ON a.user_id = p.id
      WHERE regexp_replace(coalesce(p.phone, ''), '\D', '', 'g') = v_phone
    ) INTO v_is_admin_phone;
  END IF;
  IF NOT v_is_admin_phone THEN
    RETURN true;
  END IF;
  BEGIN
    INSERT INTO public.admin_recovery_requests (phone, status)
    SELECT v_phone, 'pending'
    WHERE NOT EXISTS (
      SELECT 1 FROM public.admin_recovery_requests r
      WHERE r.phone = v_phone AND r.status = 'pending'
    );
  EXCEPTION WHEN unique_violation THEN
    NULL; -- lost a race against the dedupe index; request already recorded
  END;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.request_admin_recovery(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_admin_recovery(text) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 6) Auth rate limits (fixed window). Service-role only: the Next.js API
--    routes call py_rate_limit_hit with the service role key and fail open
--    if this table/function does not exist yet.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.auth_rate_limits (
  key text NOT NULL,
  window_start timestamptz NOT NULL,
  hit_count int NOT NULL DEFAULT 0,
  PRIMARY KEY (key, window_start)
);
ALTER TABLE public.auth_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.auth_rate_limits FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.py_rate_limit_hit(
  p_key text,
  p_limit int,
  p_window_seconds int
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_window_start timestamptz;
  v_count int;
BEGIN
  IF p_key IS NULL OR p_key = '' OR coalesce(p_limit, 0) <= 0
     OR coalesce(p_window_seconds, 0) <= 0 THEN
    RETURN true; -- misconfiguration must not lock everyone out
  END IF;
  v_window_start := to_timestamp(
    floor(extract(epoch FROM now()) / p_window_seconds) * p_window_seconds
  );
  INSERT INTO public.auth_rate_limits (key, window_start, hit_count)
  VALUES (p_key, v_window_start, 1)
  ON CONFLICT (key, window_start)
  DO UPDATE SET hit_count = public.auth_rate_limits.hit_count + 1
  RETURNING hit_count INTO v_count;
  -- Opportunistic cleanup of this key's expired windows.
  DELETE FROM public.auth_rate_limits
  WHERE key = p_key AND window_start < v_window_start;
  RETURN v_count <= p_limit;
END;
$$;
REVOKE ALL ON FUNCTION public.py_rate_limit_hit(text, int, int)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.py_rate_limit_hit(text, int, int) TO service_role;

-- ----------------------------------------------------------------------------
-- 7) Web Push subscriptions (own-row RLS)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx
  ON public.push_subscriptions (user_id);
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own push subscriptions select" ON public.push_subscriptions;
CREATE POLICY "own push subscriptions select" ON public.push_subscriptions
  FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "own push subscriptions insert" ON public.push_subscriptions;
CREATE POLICY "own push subscriptions insert" ON public.push_subscriptions
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "own push subscriptions update" ON public.push_subscriptions;
CREATE POLICY "own push subscriptions update" ON public.push_subscriptions
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "own push subscriptions delete" ON public.push_subscriptions;
CREATE POLICY "own push subscriptions delete" ON public.push_subscriptions
  FOR DELETE TO authenticated USING (user_id = auth.uid());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_subscriptions TO authenticated;

-- ----------------------------------------------------------------------------
-- 8) Idempotency keys
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.py_idempotency_keys (
  key text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  kind text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS py_idempotency_keys_user_idx
  ON public.py_idempotency_keys (user_id, kind);
ALTER TABLE public.py_idempotency_keys ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own idempotency keys select" ON public.py_idempotency_keys;
CREATE POLICY "own idempotency keys select" ON public.py_idempotency_keys
  FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "own idempotency keys insert" ON public.py_idempotency_keys;
CREATE POLICY "own idempotency keys insert" ON public.py_idempotency_keys
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
GRANT SELECT, INSERT ON public.py_idempotency_keys TO authenticated;

-- Idempotency columns + unique partial indexes on existing (live-only)
-- tables. Each block is guarded by to_regclass and index creation failures
-- (pre-existing duplicates) become NOTICEs, not migration aborts.
DO $$
BEGIN
  IF to_regclass('public.orders') IS NOT NULL THEN
    ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS client_request_id text;
    BEGIN
      CREATE UNIQUE INDEX IF NOT EXISTS orders_client_request_id_uidx
        ON public.orders (client_request_id)
        WHERE client_request_id IS NOT NULL;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'orders_client_request_id_uidx skipped (%): clean duplicates and re-run', SQLERRM;
    END;
  ELSE
    RAISE NOTICE 'orders missing: client_request_id skipped';
  END IF;

  IF to_regclass('public.py_pos_returns') IS NOT NULL THEN
    ALTER TABLE public.py_pos_returns ADD COLUMN IF NOT EXISTS idempotency_key text;
    BEGIN
      CREATE UNIQUE INDEX IF NOT EXISTS py_pos_returns_idempotency_key_uidx
        ON public.py_pos_returns (idempotency_key)
        WHERE idempotency_key IS NOT NULL;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'py_pos_returns_idempotency_key_uidx skipped (%): clean duplicates and re-run', SQLERRM;
    END;
  ELSE
    RAISE NOTICE 'py_pos_returns missing: idempotency_key skipped';
  END IF;

  IF to_regclass('public.wallet_requests') IS NOT NULL THEN
    ALTER TABLE public.wallet_requests ADD COLUMN IF NOT EXISTS idempotency_key text;
    BEGIN
      CREATE UNIQUE INDEX IF NOT EXISTS wallet_requests_user_idempotency_key_uidx
        ON public.wallet_requests (user_id, idempotency_key)
        WHERE idempotency_key IS NOT NULL;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'wallet_requests_user_idempotency_key_uidx skipped (%): clean duplicates and re-run', SQLERRM;
    END;
  ELSE
    RAISE NOTICE 'wallet_requests missing: idempotency_key skipped';
  END IF;

  IF to_regclass('public.payment_proofs') IS NOT NULL THEN
    ALTER TABLE public.payment_proofs ADD COLUMN IF NOT EXISTS idempotency_key text;
    BEGIN
      CREATE UNIQUE INDEX IF NOT EXISTS payment_proofs_idempotency_key_uidx
        ON public.payment_proofs (idempotency_key)
        WHERE idempotency_key IS NOT NULL;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'payment_proofs_idempotency_key_uidx skipped (%): clean duplicates and re-run', SQLERRM;
    END;
    -- At most one pending proof per order.
    BEGIN
      CREATE UNIQUE INDEX IF NOT EXISTS payment_proofs_one_pending_per_order_uidx
        ON public.payment_proofs (order_id)
        WHERE status = 'pending_verification';
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'payment_proofs_one_pending_per_order_uidx skipped (%): clean duplicate pending proofs and re-run', SQLERRM;
    END;
  ELSE
    RAISE NOTICE 'payment_proofs missing: idempotency_key skipped';
  END IF;

  IF to_regclass('public.wallet_transactions') IS NOT NULL THEN
    -- Column only (no unique index): a transfer writes two rows, and the
    -- existing RPCs do not set this yet.
    ALTER TABLE public.wallet_transactions ADD COLUMN IF NOT EXISTS idempotency_key text;
  ELSE
    RAISE NOTICE 'wallet_transactions missing: idempotency_key skipped';
  END IF;
END $$;
