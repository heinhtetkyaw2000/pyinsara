-- Phase 1 community columns.
-- Community tables/RLS live only in the live Supabase project (not in this repo),
-- so this migration only adds columns and intentionally makes no RLS changes.
-- Existing member rows are marked read up to migration time so old history
-- does not suddenly appear as a huge unread count.

ALTER TABLE public.py_community_members
  ADD COLUMN IF NOT EXISTS last_read_at timestamptz DEFAULT now();

UPDATE public.py_community_members
SET last_read_at = now()
WHERE last_read_at IS NULL;

ALTER TABLE public.py_community_messages
  ADD COLUMN IF NOT EXISTS is_pinned boolean DEFAULT false;

ALTER TABLE public.py_community_messages
  ADD COLUMN IF NOT EXISTS is_starred boolean DEFAULT false;

ALTER TABLE public.py_community_channel_members
  ADD COLUMN IF NOT EXISTS is_muted boolean DEFAULT false;

ALTER TABLE public.py_community_channels
  ADD COLUMN IF NOT EXISTS comments_enabled boolean DEFAULT true;
