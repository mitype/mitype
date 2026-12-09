-- Book Club launch announcement stamp (the dashboard shows the modal once
-- per subscriber). Safe to re-run.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS book_club_announced_at TIMESTAMPTZ;

-- Check: expect 1.
SELECT count(*) AS book_club_announced_col
  FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'profiles'
   AND column_name = 'book_club_announced_at';
