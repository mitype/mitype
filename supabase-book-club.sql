-- ============================================================
-- The Book Club: a members' library with author pages
-- ============================================================
-- Run once in the Supabase SQL editor. Safe to re-run.
--
-- Creates:
--   author_profiles        one row per author: title, bio, optional photo, links
--   books                  one row per book: cover, summary, store link
--   book_recommendations   one row per (book, member) with a short reason
--   book_shelves           one row per (book, member): reading, want, finished
--   book_reports           reports from members (admins read them)
--   book_events            private views and store clicks (authors see totals)
--   storage bucket         "books" (covers and author photos at <user id>/<file>)
--
-- Access: only active or trialing members can read, add, recommend, shelve
-- or report. Authors edit and delete their own books. Admins can remove any.
-- A book that gets three reports is hidden for review automatically.
-- Mitype never takes payment for a book: Buy opens the seller's own store.
-- ============================================================

-- ---------- helpers ----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.book_is_subscriber()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.subscriptions s
     WHERE s.user_id = auth.uid()
       AND s.status IN ('active', 'trialing')
  );
$$;
GRANT EXECUTE ON FUNCTION public.book_is_subscriber() TO authenticated;

CREATE OR REPLACE FUNCTION public.book_is_admin()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
     WHERE p.user_id = auth.uid() AND p.is_admin = TRUE
  );
$$;
GRANT EXECUTE ON FUNCTION public.book_is_admin() TO authenticated;

-- ---------- tables ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.author_profiles (
  user_id           UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name      TEXT CHECK (display_name IS NULL OR char_length(display_name) <= 80),
  title             TEXT CHECK (title IS NULL OR char_length(title) <= 80),
  bio               TEXT CHECK (bio IS NULL OR char_length(bio) <= 800),
  photo_url         TEXT,
  photo_path        TEXT,
  website_url       TEXT CHECK (website_url IS NULL OR char_length(website_url) <= 300),
  amazon_author_url TEXT CHECK (amazon_author_url IS NULL OR char_length(amazon_author_url) <= 300),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.books (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title           TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  summary         TEXT NOT NULL CHECK (char_length(summary) BETWEEN 1 AND 600),
  genre           TEXT NOT NULL DEFAULT 'other'
                    CHECK (genre IN ('money','business','fiction','nonfiction','selfhelp','cooking','coloring','kids','poetry','faith','other')),
  cover_url       TEXT NOT NULL,
  cover_path      TEXT NOT NULL,
  store_url       TEXT NOT NULL CHECK (store_url ~* '^https://' AND char_length(store_url) <= 500),
  store_name      TEXT NOT NULL CHECK (char_length(store_name) BETWEEN 1 AND 60),
  price_text      TEXT CHECK (price_text IS NULL OR char_length(price_text) <= 30),
  is_affiliate    BOOLEAN NOT NULL DEFAULT FALSE,
  status          TEXT NOT NULL DEFAULT 'published'
                    CHECK (status IN ('published','hidden','review')),
  recommend_count INTEGER NOT NULL DEFAULT 0,
  reading_count   INTEGER NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_books_created ON public.books(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_books_user    ON public.books(user_id);
CREATE INDEX IF NOT EXISTS idx_books_genre   ON public.books(genre);

CREATE TABLE IF NOT EXISTS public.book_recommendations (
  book_id    UUID NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reason     TEXT CHECK (reason IS NULL OR char_length(reason) <= 140),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (book_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_book_recs_user ON public.book_recommendations(user_id);

CREATE TABLE IF NOT EXISTS public.book_shelves (
  book_id    UUID NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  shelf      TEXT NOT NULL CHECK (shelf IN ('reading','want','finished')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (book_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_book_shelves_user ON public.book_shelves(user_id);

CREATE TABLE IF NOT EXISTS public.book_reports (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id          UUID NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  reporter_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reason           TEXT CHECK (reason IS NULL OR char_length(reason) <= 200),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (book_id, reporter_user_id)
);

CREATE TABLE IF NOT EXISTS public.book_events (
  id         BIGSERIAL PRIMARY KEY,
  book_id    UUID NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('view','click')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_book_events_book ON public.book_events(book_id, kind);

ALTER TABLE public.author_profiles       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.books                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.book_recommendations  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.book_shelves          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.book_reports          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.book_events           ENABLE ROW LEVEL SECURITY;

-- ---------- policies ----------------------------------------------------------
DROP POLICY IF EXISTS author_profiles_read   ON public.author_profiles;
DROP POLICY IF EXISTS author_profiles_insert ON public.author_profiles;
DROP POLICY IF EXISTS author_profiles_update ON public.author_profiles;
DROP POLICY IF EXISTS author_profiles_delete ON public.author_profiles;
CREATE POLICY author_profiles_read ON public.author_profiles FOR SELECT TO authenticated
  USING (public.book_is_subscriber());
CREATE POLICY author_profiles_insert ON public.author_profiles FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND public.book_is_subscriber());
CREATE POLICY author_profiles_update ON public.author_profiles FOR UPDATE TO authenticated
  USING (auth.uid() = user_id AND public.book_is_subscriber())
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY author_profiles_delete ON public.author_profiles FOR DELETE TO authenticated
  USING (auth.uid() = user_id OR public.book_is_admin());

DROP POLICY IF EXISTS books_read   ON public.books;
DROP POLICY IF EXISTS books_insert ON public.books;
DROP POLICY IF EXISTS books_update ON public.books;
DROP POLICY IF EXISTS books_delete ON public.books;
CREATE POLICY books_read ON public.books FOR SELECT TO authenticated
  USING (public.book_is_subscriber()
         AND (status = 'published' OR user_id = auth.uid() OR public.book_is_admin()));
CREATE POLICY books_insert ON public.books FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND public.book_is_subscriber());
CREATE POLICY books_update ON public.books FOR UPDATE TO authenticated
  USING ((auth.uid() = user_id AND public.book_is_subscriber()) OR public.book_is_admin())
  WITH CHECK (auth.uid() = user_id OR public.book_is_admin());
CREATE POLICY books_delete ON public.books FOR DELETE TO authenticated
  USING (auth.uid() = user_id OR public.book_is_admin());

DROP POLICY IF EXISTS book_recs_read   ON public.book_recommendations;
DROP POLICY IF EXISTS book_recs_insert ON public.book_recommendations;
DROP POLICY IF EXISTS book_recs_update ON public.book_recommendations;
DROP POLICY IF EXISTS book_recs_delete ON public.book_recommendations;
CREATE POLICY book_recs_read ON public.book_recommendations FOR SELECT TO authenticated
  USING (public.book_is_subscriber());
CREATE POLICY book_recs_insert ON public.book_recommendations FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND public.book_is_subscriber());
CREATE POLICY book_recs_update ON public.book_recommendations FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY book_recs_delete ON public.book_recommendations FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS book_shelves_read   ON public.book_shelves;
DROP POLICY IF EXISTS book_shelves_insert ON public.book_shelves;
DROP POLICY IF EXISTS book_shelves_update ON public.book_shelves;
DROP POLICY IF EXISTS book_shelves_delete ON public.book_shelves;
CREATE POLICY book_shelves_read ON public.book_shelves FOR SELECT TO authenticated
  USING (public.book_is_subscriber());
CREATE POLICY book_shelves_insert ON public.book_shelves FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND public.book_is_subscriber());
CREATE POLICY book_shelves_update ON public.book_shelves FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY book_shelves_delete ON public.book_shelves FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS book_reports_insert     ON public.book_reports;
DROP POLICY IF EXISTS book_reports_admin_read ON public.book_reports;
DROP POLICY IF EXISTS book_reports_admin_del  ON public.book_reports;
CREATE POLICY book_reports_insert ON public.book_reports FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = reporter_user_id AND public.book_is_subscriber());
CREATE POLICY book_reports_admin_read ON public.book_reports FOR SELECT TO authenticated
  USING (public.book_is_admin());
CREATE POLICY book_reports_admin_del ON public.book_reports FOR DELETE TO authenticated
  USING (public.book_is_admin());

-- Events are write-only for members. Authors read their totals through
-- book_stats() below.
DROP POLICY IF EXISTS book_events_insert ON public.book_events;
CREATE POLICY book_events_insert ON public.book_events FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND public.book_is_subscriber());

-- ---------- books: protected columns -----------------------------------------
-- New books start published with zero counts, and one author can hold 25.
CREATE OR REPLACE FUNCTION public.books_before_insert()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    IF (SELECT count(*) FROM public.books WHERE user_id = NEW.user_id) >= 25 THEN
      RAISE EXCEPTION 'book_limit_reached';
    END IF;
    NEW.recommend_count := 0;
    NEW.reading_count := 0;
    NEW.status := 'published';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_books_before_insert ON public.books;
CREATE TRIGGER trg_books_before_insert
  BEFORE INSERT ON public.books
  FOR EACH ROW EXECUTE FUNCTION public.books_before_insert();

-- Nobody can edit counts or the owner directly. Authors can switch a book
-- between published and hidden. Only admins can release a book held for review.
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
DROP TRIGGER IF EXISTS trg_books_lock_columns ON public.books;
CREATE TRIGGER trg_books_lock_columns
  BEFORE UPDATE ON public.books
  FOR EACH ROW EXECUTE FUNCTION public.books_lock_columns();

-- ---------- recommendation counter and author notification --------------------
CREATE OR REPLACE FUNCTION public.book_recs_after_change()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  owner_id  UUID;
  book_name TEXT;
  rec_name  TEXT;
BEGIN
  PERFORM set_config('mitype.books_internal', '1', true);
  IF TG_OP = 'INSERT' THEN
    UPDATE public.books SET recommend_count = recommend_count + 1 WHERE id = NEW.book_id;
    SELECT user_id, title INTO owner_id, book_name FROM public.books WHERE id = NEW.book_id;
    IF owner_id IS NOT NULL AND owner_id <> NEW.user_id THEN
      SELECT username INTO rec_name FROM public.profiles WHERE user_id = NEW.user_id;
      INSERT INTO public.notifications (user_id, type, title, body, action_url, related_user_id)
      VALUES (
        owner_id,
        'book_recommended',
        'Someone recommended your book',
        COALESCE('@' || rec_name, 'A member') || ' recommended ' || COALESCE(book_name, 'your book') || ' in the Book Club.',
        '/book-club?book=' || NEW.book_id::text,
        NEW.user_id
      );
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.books SET recommend_count = GREATEST(recommend_count - 1, 0) WHERE id = OLD.book_id;
  END IF;
  PERFORM set_config('mitype.books_internal', '', true);
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_book_recs_change ON public.book_recommendations;
CREATE TRIGGER trg_book_recs_change
  AFTER INSERT OR DELETE ON public.book_recommendations
  FOR EACH ROW EXECUTE FUNCTION public.book_recs_after_change();

-- Authors cannot recommend their own book.
CREATE OR REPLACE FUNCTION public.book_recs_block_self()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.books b WHERE b.id = NEW.book_id AND b.user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'cannot_recommend_own_book';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_book_recs_block_self ON public.book_recommendations;
CREATE TRIGGER trg_book_recs_block_self
  BEFORE INSERT ON public.book_recommendations
  FOR EACH ROW EXECUTE FUNCTION public.book_recs_block_self();

-- ---------- reading counter ----------------------------------------------------
CREATE OR REPLACE FUNCTION public.book_shelves_after_change()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM set_config('mitype.books_internal', '1', true);
  IF TG_OP = 'INSERT' THEN
    IF NEW.shelf = 'reading' THEN
      UPDATE public.books SET reading_count = reading_count + 1 WHERE id = NEW.book_id;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.shelf = 'reading' AND NEW.shelf <> 'reading' THEN
      UPDATE public.books SET reading_count = GREATEST(reading_count - 1, 0) WHERE id = NEW.book_id;
    ELSIF OLD.shelf <> 'reading' AND NEW.shelf = 'reading' THEN
      UPDATE public.books SET reading_count = reading_count + 1 WHERE id = NEW.book_id;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.shelf = 'reading' THEN
      UPDATE public.books SET reading_count = GREATEST(reading_count - 1, 0) WHERE id = OLD.book_id;
    END IF;
  END IF;
  PERFORM set_config('mitype.books_internal', '', true);
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_book_shelves_change ON public.book_shelves;
CREATE TRIGGER trg_book_shelves_change
  AFTER INSERT OR UPDATE OR DELETE ON public.book_shelves
  FOR EACH ROW EXECUTE FUNCTION public.book_shelves_after_change();

-- ---------- three reports hide a book for review -------------------------------
CREATE OR REPLACE FUNCTION public.book_reports_after_insert()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (SELECT count(*) FROM public.book_reports WHERE book_id = NEW.book_id) >= 3 THEN
    PERFORM set_config('mitype.books_internal', '1', true);
    UPDATE public.books SET status = 'review' WHERE id = NEW.book_id AND status = 'published';
    PERFORM set_config('mitype.books_internal', '', true);
  END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_book_reports_after_insert ON public.book_reports;
CREATE TRIGGER trg_book_reports_after_insert
  AFTER INSERT ON public.book_reports
  FOR EACH ROW EXECUTE FUNCTION public.book_reports_after_insert();

-- ---------- author stats ---------------------------------------------------------
-- Totals for the caller's own books only.
CREATE OR REPLACE FUNCTION public.book_stats()
RETURNS TABLE (book_id UUID, views BIGINT, clicks BIGINT)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT b.id,
         COALESCE(SUM(CASE WHEN e.kind = 'view'  THEN 1 ELSE 0 END), 0)::BIGINT,
         COALESCE(SUM(CASE WHEN e.kind = 'click' THEN 1 ELSE 0 END), 0)::BIGINT
    FROM public.books b
    LEFT JOIN public.book_events e ON e.book_id = b.id
   WHERE b.user_id = auth.uid()
   GROUP BY b.id;
$$;
GRANT EXECUTE ON FUNCTION public.book_stats() TO authenticated;

-- ---------- storage ---------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES ('books', 'books', true, 5242880, ARRAY['image/jpeg','image/png','image/webp'])
  ON CONFLICT (id) DO UPDATE
    SET file_size_limit = EXCLUDED.file_size_limit,
        allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Book images are publicly readable"   ON storage.objects;
DROP POLICY IF EXISTS "Members upload own book images"      ON storage.objects;
DROP POLICY IF EXISTS "Owners and admins delete book images" ON storage.objects;
CREATE POLICY "Book images are publicly readable"
  ON storage.objects FOR SELECT USING (bucket_id = 'books');
CREATE POLICY "Members upload own book images"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'books'
              AND auth.uid()::text = (storage.foldername(name))[1]
              AND public.book_is_subscriber());
CREATE POLICY "Owners and admins delete book images"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'books'
         AND (auth.uid()::text = (storage.foldername(name))[1] OR public.book_is_admin()));

-- ---------- Check ---------------------------------------------------------------------
-- Expect: tables = 6, bucket = 1, policies = 23.
SELECT
  (SELECT count(*) FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name IN ('author_profiles','books','book_recommendations','book_shelves','book_reports','book_events')) AS tables,
  (SELECT count(*) FROM storage.buckets WHERE id = 'books') AS bucket,
  (SELECT count(*) FROM pg_policies
    WHERE (schemaname = 'public' AND tablename IN ('author_profiles','books','book_recommendations','book_shelves','book_reports','book_events'))
       OR (schemaname = 'storage' AND policyname IN ('Book images are publicly readable','Members upload own book images','Owners and admins delete book images'))) AS policies;
