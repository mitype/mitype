-- ============================================================
-- Book Club alerts
-- ============================================================
-- Run once in the Supabase SQL editor, after supabase-book-club.sql.
-- Safe to re-run.
--
-- Members get a bell alert (and a phone push if they have notifications on) when:
--   * one of their Top Friends adds a book to the Book Club
--   * one of their Top Friends recommends a book
-- Authors also get a phone push when someone recommends their book.
--
-- Friend alerts stay OFF until you switch them on at launch (see the last
-- lines of this file), so testing the Book Club as admin never alerts anyone.
-- Deleting a book also removes its alerts so nobody taps a dead link.
-- ============================================================

-- ---------- launch switch ------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.book_club_settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
ALTER TABLE public.book_club_settings ENABLE ROW LEVEL SECURITY;  -- no policies: only the database reads it
INSERT INTO public.book_club_settings (key, value) VALUES ('friend_alerts', 'off')
  ON CONFLICT (key) DO NOTHING;

-- ---------- helper: one alert (bell + best-effort push) ------------------------------
CREATE OR REPLACE FUNCTION public.bk_notify(
  p_user UUID, p_type TEXT, p_title TEXT, p_body TEXT, p_url TEXT, p_actor UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- The same person never gets the same alert twice for the same book and actor.
  IF EXISTS (
    SELECT 1 FROM public.notifications n
     WHERE n.user_id = p_user AND n.type = p_type
       AND n.action_url = p_url AND n.related_user_id IS NOT DISTINCT FROM p_actor
  ) THEN
    RETURN;
  END IF;
  INSERT INTO public.notifications (user_id, type, title, body, action_url, related_user_id)
  VALUES (p_user, p_type, p_title, p_body, p_url, p_actor);
  BEGIN
    PERFORM public.send_push(p_user, p_title, p_body, p_url, p_type);
  EXCEPTION WHEN OTHERS THEN
    NULL;  -- push is best effort and never blocks the action
  END;
EXCEPTION WHEN OTHERS THEN
  NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.bk_notify(UUID, TEXT, TEXT, TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bk_friend_alerts_on()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((SELECT value FROM public.book_club_settings WHERE key = 'friend_alerts'), 'off') = 'on';
$$;
REVOKE ALL ON FUNCTION public.bk_friend_alerts_on() FROM PUBLIC, anon, authenticated;

-- ---------- a Top Friend adds a book -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.books_alert_friends()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r RECORD;
  who TEXT;
BEGIN
  IF NEW.status <> 'published' OR NOT public.bk_friend_alerts_on() THEN
    RETURN NULL;
  END IF;
  SELECT COALESCE('@' || username, 'A Top Friend') INTO who FROM public.profiles WHERE user_id = NEW.user_id;
  FOR r IN
    SELECT t.owner_id
      FROM public.top_friends t
      JOIN public.subscriptions s ON s.user_id = t.owner_id AND s.status IN ('active', 'trialing')
     WHERE t.friend_id = NEW.user_id AND t.status = 'approved' AND t.owner_id <> NEW.user_id
     LIMIT 500
  LOOP
    PERFORM public.bk_notify(
      r.owner_id, 'book_friend_new',
      'A Top Friend added a book',
      COALESCE(who, 'A Top Friend') || ' added ' || NEW.title || ' to the Book Club.',
      '/book-club?book=' || NEW.id::text,
      NEW.user_id
    );
  END LOOP;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_books_alert_friends ON public.books;
CREATE TRIGGER trg_books_alert_friends
  AFTER INSERT ON public.books
  FOR EACH ROW EXECUTE FUNCTION public.books_alert_friends();

-- ---------- recommendations: author alert (now with push) and Top Friend alerts ---------------
CREATE OR REPLACE FUNCTION public.book_recs_after_change()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  book_owner UUID;
  book_name TEXT;
  rec_name  TEXT;
  r         RECORD;
BEGIN
  PERFORM set_config('mitype.books_internal', '1', true);
  IF TG_OP = 'INSERT' THEN
    UPDATE public.books SET recommend_count = recommend_count + 1 WHERE id = NEW.book_id;
    SELECT user_id, title INTO book_owner, book_name FROM public.books WHERE id = NEW.book_id;
    SELECT username INTO rec_name FROM public.profiles WHERE user_id = NEW.user_id;

    -- The author hears about every recommendation.
    IF book_owner IS NOT NULL AND book_owner <> NEW.user_id THEN
      PERFORM public.bk_notify(
        book_owner, 'book_recommended',
        'Someone recommended your book',
        COALESCE('@' || rec_name, 'A member') || ' recommended ' || COALESCE(book_name, 'your book') || ' in the Book Club.',
        '/book-club?book=' || NEW.book_id::text,
        NEW.user_id
      );
    END IF;

    -- Members who have the recommender as a Top Friend hear about it too.
    IF book_owner IS NOT NULL AND public.bk_friend_alerts_on() THEN
      FOR r IN
        SELECT t.owner_id AS member
          FROM public.top_friends t
          JOIN public.subscriptions s ON s.user_id = t.owner_id AND s.status IN ('active', 'trialing')
         WHERE t.friend_id = NEW.user_id AND t.status = 'approved'
           AND t.owner_id <> NEW.user_id AND t.owner_id <> book_owner
         LIMIT 500
      LOOP
        PERFORM public.bk_notify(
          r.member, 'book_friend_recommended',
          'A Top Friend recommends a book',
          COALESCE('@' || rec_name, 'A Top Friend') || ' recommends ' || COALESCE(book_name, 'a book') || '.',
          '/book-club?book=' || NEW.book_id::text,
          NEW.user_id
        );
      END LOOP;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.books SET recommend_count = GREATEST(recommend_count - 1, 0) WHERE id = OLD.book_id;
  END IF;
  PERFORM set_config('mitype.books_internal', '', true);
  RETURN NULL;
END;
$$;
-- (the trigger trg_book_recs_change from supabase-book-club.sql already points at this function)

-- ---------- deleting a book removes its alerts --------------------------------------------------------
CREATE OR REPLACE FUNCTION public.books_clear_alerts()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.notifications
   WHERE action_url = '/book-club?book=' || OLD.id::text
     AND type IN ('book_friend_new', 'book_friend_recommended', 'book_recommended');
  RETURN OLD;
END;
$$;
DROP TRIGGER IF EXISTS trg_books_clear_alerts ON public.books;
CREATE TRIGGER trg_books_clear_alerts
  BEFORE DELETE ON public.books
  FOR EACH ROW EXECUTE FUNCTION public.books_clear_alerts();

-- ---------- Check ---------------------------------------------------------------------------------------------
-- Expect: triggers = 3 (alert friends, recommendation counter, clear alerts), friend_alerts = off
SELECT
  (SELECT count(*) FROM pg_trigger
    WHERE NOT tgisinternal AND tgname IN ('trg_books_alert_friends', 'trg_book_recs_change', 'trg_books_clear_alerts')) AS triggers,
  (SELECT value FROM public.book_club_settings WHERE key = 'friend_alerts') AS friend_alerts;

-- ---------- AT LAUNCH ONLY: switch Top Friend alerts on -------------------------------------------------
-- Run this single line when you set BOOK_CLUB_LIVE to true:
--   UPDATE public.book_club_settings SET value = 'on' WHERE key = 'friend_alerts';


-- Book Club launch announcement stamp (the dashboard shows the modal once
-- per subscriber). Safe to re-run.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS book_club_announced_at TIMESTAMPTZ;

-- Check: expect 1.
SELECT count(*) AS book_club_announced_col
  FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'profiles'
   AND column_name = 'book_club_announced_at';


-- ---------- Launch: switch Top Friend alerts on -----------------------------------------------------------
UPDATE public.book_club_settings SET value = 'on' WHERE key = 'friend_alerts';

-- Final check: expect triggers = 3, friend_alerts = on, book_club_announced_col = 1
SELECT
  (SELECT count(*) FROM pg_trigger
    WHERE NOT tgisinternal AND tgname IN ('trg_books_alert_friends', 'trg_book_recs_change', 'trg_books_clear_alerts')) AS triggers,
  (SELECT value FROM public.book_club_settings WHERE key = 'friend_alerts') AS friend_alerts,
  (SELECT count(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'book_club_announced_at') AS book_club_announced_col;
