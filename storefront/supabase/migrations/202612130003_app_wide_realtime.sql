-- Enable Supabase Realtime for existing public tables used by Pyinsara.
-- Run this migration in the Supabase SQL Editor or with the Supabase CLI.
DO $migration$
DECLARE
  target RECORD;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOR target IN
      SELECT schemaname, tablename
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public'
    LOOP
      NULL;
    END LOOP;

    FOR target IN
      SELECT t.tablename
      FROM pg_tables t
      WHERE t.schemaname = 'public'
        AND NOT EXISTS (
          SELECT 1 FROM pg_publication_tables p
          WHERE p.pubname = 'supabase_realtime'
            AND p.schemaname = 'public'
            AND p.tablename = t.tablename
        )
    LOOP
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', target.tablename);
    END LOOP;
  END IF;
END;
$migration$;
