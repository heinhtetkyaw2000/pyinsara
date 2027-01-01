-- Phase 3 community (channels): polls, scheduled posts, bans,
-- join approval, channel views/analytics.
-- Community tables live only in the live Supabase project (not in this repo).
-- Run this in the Supabase SQL Editor. Safe to re-run (idempotent).
-- NOTE: id columns are uuid, matching auth.users ids and the channel/post
-- ids the app already uses. The frontend tolerates these tables/columns
-- being absent, so features stay inactive until this SQL is run.

-- 1) Channel polls ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.py_community_channel_polls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL,
  post_id uuid,
  question text NOT NULL,
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.py_community_channel_polls ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "polls select authenticated" ON public.py_community_channel_polls;
CREATE POLICY "polls select authenticated" ON public.py_community_channel_polls
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "polls insert own" ON public.py_community_channel_polls;
CREATE POLICY "polls insert own" ON public.py_community_channel_polls
  FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());
DROP POLICY IF EXISTS "polls update own" ON public.py_community_channel_polls;
CREATE POLICY "polls update own" ON public.py_community_channel_polls
  FOR UPDATE TO authenticated
  USING (created_by = auth.uid()) WITH CHECK (created_by = auth.uid());
DROP POLICY IF EXISTS "polls delete own" ON public.py_community_channel_polls;
CREATE POLICY "polls delete own" ON public.py_community_channel_polls
  FOR DELETE TO authenticated USING (created_by = auth.uid());

-- 2) Poll votes ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.py_community_poll_votes (
  poll_id uuid NOT NULL REFERENCES public.py_community_channel_polls (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  option_index int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (poll_id, user_id)
);
ALTER TABLE public.py_community_poll_votes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "poll votes select authenticated" ON public.py_community_poll_votes;
CREATE POLICY "poll votes select authenticated" ON public.py_community_poll_votes
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "poll votes insert own" ON public.py_community_poll_votes;
CREATE POLICY "poll votes insert own" ON public.py_community_poll_votes
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "poll votes update own" ON public.py_community_poll_votes;
CREATE POLICY "poll votes update own" ON public.py_community_poll_votes
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "poll votes delete own" ON public.py_community_poll_votes;
CREATE POLICY "poll votes delete own" ON public.py_community_poll_votes
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- 3) Channel bans -------------------------------------------------------------
-- LIMITATION: these policies are intentionally permissive for authenticated
-- users because channel owner/admin membership lives in
-- py_community_channel_members, whose exact RLS shape is not in this repo.
-- The UI restricts ban/unban actions to the channel owner/admins; a stricter
-- policy (EXISTS check against py_community_channel_members) can replace
-- these once that table's policies are reviewed in the live project.
CREATE TABLE IF NOT EXISTS public.py_community_channel_bans (
  channel_id uuid NOT NULL,
  user_id uuid NOT NULL,
  banned_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (channel_id, user_id)
);
ALTER TABLE public.py_community_channel_bans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "channel bans select authenticated" ON public.py_community_channel_bans;
CREATE POLICY "channel bans select authenticated" ON public.py_community_channel_bans
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "channel bans insert authenticated" ON public.py_community_channel_bans;
CREATE POLICY "channel bans insert authenticated" ON public.py_community_channel_bans
  FOR INSERT TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "channel bans delete authenticated" ON public.py_community_channel_bans;
CREATE POLICY "channel bans delete authenticated" ON public.py_community_channel_bans
  FOR DELETE TO authenticated USING (true);

-- 4) Channel views (analytics) ------------------------------------------------
CREATE TABLE IF NOT EXISTS public.py_community_channel_views (
  channel_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  viewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (channel_id, user_id)
);
ALTER TABLE public.py_community_channel_views ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "channel views select authenticated" ON public.py_community_channel_views;
CREATE POLICY "channel views select authenticated" ON public.py_community_channel_views
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "channel views insert own" ON public.py_community_channel_views;
CREATE POLICY "channel views insert own" ON public.py_community_channel_views
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "channel views update own" ON public.py_community_channel_views;
CREATE POLICY "channel views update own" ON public.py_community_channel_views
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- 5) Scheduled posts, join approval, member status ----------------------------
ALTER TABLE public.py_community_channel_posts
  ADD COLUMN IF NOT EXISTS scheduled_at timestamptz;
ALTER TABLE public.py_community_channels
  ADD COLUMN IF NOT EXISTS join_approval boolean DEFAULT false;
ALTER TABLE public.py_community_channel_members
  ADD COLUMN IF NOT EXISTS status text DEFAULT 'active';
