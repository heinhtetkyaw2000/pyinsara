-- Phase 2 community: safety (block/report/delete-for-me), privacy,
-- group management (announcement/photo), disappearing messages.
-- Community tables live only in the live Supabase project (not in this repo).
-- Run this in the Supabase SQL Editor. Safe to re-run (idempotent).
-- NOTE: id columns are uuid, matching auth.users ids and the ids the app
-- already uses for rooms/messages (uuid strings in the frontend).

-- 1) Blocks -----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.py_community_blocks (
  blocker_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
ALTER TABLE public.py_community_blocks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own blocks select" ON public.py_community_blocks;
CREATE POLICY "own blocks select" ON public.py_community_blocks
  FOR SELECT TO authenticated USING (blocker_id = auth.uid());
DROP POLICY IF EXISTS "own blocks insert" ON public.py_community_blocks;
CREATE POLICY "own blocks insert" ON public.py_community_blocks
  FOR INSERT TO authenticated WITH CHECK (blocker_id = auth.uid());
DROP POLICY IF EXISTS "own blocks delete" ON public.py_community_blocks;
CREATE POLICY "own blocks delete" ON public.py_community_blocks
  FOR DELETE TO authenticated USING (blocker_id = auth.uid());

-- 2) Reports ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.py_community_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  reported_user_id uuid,
  room_id uuid,
  message_id uuid,
  channel_id uuid,
  post_id uuid,
  reason text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.py_community_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own reports insert" ON public.py_community_reports;
CREATE POLICY "own reports insert" ON public.py_community_reports
  FOR INSERT TO authenticated WITH CHECK (reporter_id = auth.uid());
DROP POLICY IF EXISTS "own or admin reports select" ON public.py_community_reports;
CREATE POLICY "own or admin reports select" ON public.py_community_reports
  FOR SELECT TO authenticated
  USING (reporter_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS "admin reports update" ON public.py_community_reports;
CREATE POLICY "admin reports update" ON public.py_community_reports
  FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- 3) Delete-for-me -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.py_community_message_hides (
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  message_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, message_id)
);
ALTER TABLE public.py_community_message_hides ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own hides select" ON public.py_community_message_hides;
CREATE POLICY "own hides select" ON public.py_community_message_hides
  FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "own hides insert" ON public.py_community_message_hides;
CREATE POLICY "own hides insert" ON public.py_community_message_hides
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "own hides delete" ON public.py_community_message_hides;
CREATE POLICY "own hides delete" ON public.py_community_message_hides
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- 4) Privacy settings on profiles -------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS show_last_seen boolean DEFAULT true;
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS show_read_receipts boolean DEFAULT true;
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS show_profile_photo boolean DEFAULT true;

-- 5) Group management + disappearing messages --------------------------------
ALTER TABLE public.py_community_rooms
  ADD COLUMN IF NOT EXISTS announcement text;
ALTER TABLE public.py_community_rooms
  ADD COLUMN IF NOT EXISTS avatar_path text;
ALTER TABLE public.py_community_rooms
  ADD COLUMN IF NOT EXISTS disappearing_hours int;
ALTER TABLE public.py_community_members
  ADD COLUMN IF NOT EXISTS role text DEFAULT 'member';
