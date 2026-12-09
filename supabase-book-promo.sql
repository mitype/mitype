-- ============================================================
-- Book Club: new book announcements
-- ============================================================
-- Run once in the Supabase SQL editor, after supabase-book-club.sql and
-- supabase-book-alerts.sql. Safe to re-run.
--
-- When an author adds a book:
--   * their FIRST book always notifies every subscriber
--   * later books notify every subscriber only if the author switched
--     "Tell every member" on (once per 24 hours); otherwise only the members
--     they are in approved messaging with are notified
--   * Top Friends who already got the Top Friend alert are not told twice
-- Existing books are not announced. Deleting a book removes its alerts.
-- Uses the same launch switch as the other Book Club alerts.
-- ============================================================

ALTER TABLE public.books
  ADD COLUMN IF NOT EXISTS announce_all BOOLEAN NOT NULL DEFAULT FALSE;

-- ---------- insert rules: first book is always announced to everyone ----------
CREATE OR REPLACE FUNCTION public.books_before_insert()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  prior INT;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    SELECT count(*) INTO prior FROM public.books WHERE user_id = NEW.user_id;
    IF prior >= 25 THEN
      RAISE EXCEPTION 'book_limit_reached';
    END IF;
    NEW.recommend_count := 0;
    NEW.reading_count := 0;
    NEW.status := 'published';
    IF prior = 0 THEN
      NEW.announce_all := TRUE;
    ELSIF NEW.announce_all AND EXISTS (
      SELECT 1 FROM public.books b
       WHERE b.user_id = NEW.user_id AND b.announce_all
         AND b.created_at > NOW() - INTERVAL '24 hours'
    ) THEN
      NEW.announce_all := FALSE;  -- one announcement to everyone per 24 hours
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- ---------- nobody can flip the announcement choice after the fact ----------
CREATE OR REPLACE FUNCTION public.books_lock_columns()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL
     AND COALESCE(current_setting('mitype.books_internal', true), '') <> '1' THEN
    NEW.user_id := OLD.user_id;
    NEW.recommend_count := OLD.recommend_count;
    NEW.reading_count := OLD.reading_count;
    NEW.announce_all := OLD.announce_all;
    IF NOT public.book_is_admin() THEN
      IF OLD.status = 'review' OR NEW.status NOT IN ('published','hidden') THEN
        NEW.status := OLD.status;
      END IF;
    END IF;
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

-- ---------- the announcement ----------
CREATE OR REPLACE FUNCTION public.books_announce_new()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r   RECORD;
  who TEXT;
  url TEXT;
BEGIN
  IF NEW.status <> 'published' OR NOT public.bk_friend_alerts_on() THEN
    RETURN NULL;
  END IF;
  SELECT COALESCE('@' || username, 'A member') INTO who FROM public.profiles WHERE user_id = NEW.user_id;
  url := '/book-club?book=' || NEW.id::text;

  IF NEW.announce_all THEN
    FOR r IN
      SELECT s.user_id AS member
        FROM public.subscriptions s
       WHERE s.status IN ('active', 'trialing') AND s.user_id <> NEW.user_id
       LIMIT 5000
    LOOP
      IF NOT EXISTS (SELECT 1 FROM public.notifications n
                      WHERE n.user_id = r.member AND n.type = 'book_friend_new' AND n.action_url = url) THEN
        PERFORM public.bk_notify(
          r.member, 'book_new', 'New book in the Book Club',
          COALESCE(who, 'A member') || ' added ' || NEW.title || ' to the Book Club.',
          url, NEW.user_id);
      END IF;
    END LOOP;
  ELSE
    FOR r IN
      SELECT DISTINCT p AS member
        FROM public.conversations c
       CROSS JOIN LATERAL unnest(c.participant_ids) AS p
        JOIN public.subscriptions s ON s.user_id = p AND s.status IN ('active', 'trialing')
       WHERE c.kind = 'dm' AND c.status = 'approved'
         AND NEW.user_id = ANY (c.participant_ids)
         AND p <> NEW.user_id
       LIMIT 2000
    LOOP
      IF NOT EXISTS (SELECT 1 FROM public.notifications n
                      WHERE n.user_id = r.member AND n.type = 'book_friend_new' AND n.action_url = url) THEN
        PERFORM public.bk_notify(
          r.member, 'book_new', 'New book in the Book Club',
          COALESCE(who, 'A member') || ' added ' || NEW.title || ' to the Book Club.',
          url, NEW.user_id);
      END IF;
    END LOOP;
  END IF;
  RETURN NULL;
END;
$$;
-- Runs after trg_books_alert_friends (triggers fire in name order).
DROP TRIGGER IF EXISTS trg_books_announce_new ON public.books;
CREATE TRIGGER trg_books_announce_new
  AFTER INSERT ON public.books
  FOR EACH ROW EXECUTE FUNCTION public.books_announce_new();

-- ---------- deleting a book removes all of its alerts ----------
CREATE OR REPLACE FUNCTION public.books_clear_alerts()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.notifications
   WHERE action_url = '/book-club?book=' || OLD.id::text
     AND type IN ('book_friend_new', 'book_friend_recommended', 'book_recommended', 'book_new');
  RETURN OLD;
END;
$$;

-- ---------- Check ----------
-- Expect: announce_col = 1, triggers = 2 (alert friends, announce new)
SELECT
  (SELECT count(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'books' AND column_name = 'announce_all') AS announce_col,
  (SELECT count(*) FROM pg_trigger
    WHERE NOT tgisinternal AND tgname IN ('trg_books_announce_new', 'trg_books_alert_friends')) AS triggers;
