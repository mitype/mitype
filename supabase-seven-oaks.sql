-- Seven Oaks Social Club: perks, the weekly bowling leaderboard and
-- Friday night reminders.
--
-- Run this once in the Supabase SQL editor. It only adds new tables and
-- functions (nothing existing is changed), and it is safe to run again.
--
--   1. seven_oaks_stats      days visited, games finished, games won (for perks)
--   2. seven_oaks_bowling    finished bowling scores (for the weekly leaderboard)
--   3. seven_oaks_reminders  members who asked for a Friday night reminder
--   4. functions the club calls (members can only change their own rows,
--      and only through these functions)
--   5. seven_oaks_send_reminders(), called by the /api/cron/seven-oaks-reminders job

-- ---------- 1. stats -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.seven_oaks_stats (
  user_id     UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  visit_days  INT NOT NULL DEFAULT 0,
  last_visit  DATE,
  games       INT NOT NULL DEFAULT 0,
  wins        INT NOT NULL DEFAULT 0,
  last_game   TIMESTAMPTZ,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.seven_oaks_stats ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS seven_oaks_stats_own ON public.seven_oaks_stats;
CREATE POLICY seven_oaks_stats_own ON public.seven_oaks_stats
  FOR SELECT USING (auth.uid() = user_id);

-- ---------- 2. bowling scores ----------------------------------------------------
CREATE TABLE IF NOT EXISTS public.seven_oaks_bowling (
  id         BIGSERIAL PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  score      INT NOT NULL CHECK (score BETWEEN 0 AND 300),
  played_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS seven_oaks_bowling_time_idx ON public.seven_oaks_bowling (played_at DESC);
-- No policies: read and written only through the functions below.
ALTER TABLE public.seven_oaks_bowling ENABLE ROW LEVEL SECURITY;

-- ---------- 3. reminders ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.seven_oaks_reminders (
  user_id    UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  last_sent  DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.seven_oaks_reminders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS seven_oaks_reminders_select ON public.seven_oaks_reminders;
CREATE POLICY seven_oaks_reminders_select ON public.seven_oaks_reminders
  FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS seven_oaks_reminders_insert ON public.seven_oaks_reminders;
CREATE POLICY seven_oaks_reminders_insert ON public.seven_oaks_reminders
  FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS seven_oaks_reminders_delete ON public.seven_oaks_reminders;
CREATE POLICY seven_oaks_reminders_delete ON public.seven_oaks_reminders
  FOR DELETE USING (auth.uid() = user_id);

-- ---------- 4. functions the club calls -------------------------------------------

-- Counts today as a visit (once per Pacific day) and returns the member's stats.
CREATE OR REPLACE FUNCTION public.seven_oaks_visit()
RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me UUID := auth.uid();
  v_today DATE := (NOW() AT TIME ZONE 'America/Los_Angeles')::DATE;
  v_row public.seven_oaks_stats;
BEGIN
  IF v_me IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public.seven_oaks_stats AS s (user_id, visit_days, last_visit)
    VALUES (v_me, 1, v_today)
  ON CONFLICT (user_id) DO UPDATE
    SET visit_days = s.visit_days + CASE WHEN s.last_visit IS DISTINCT FROM v_today THEN 1 ELSE 0 END,
        last_visit = v_today,
        updated_at = NOW()
  RETURNING * INTO v_row;
  RETURN json_build_object('visit_days', v_row.visit_days, 'games', v_row.games, 'wins', v_row.wins);
END;
$$;

-- Records a finished game: one more game, a win if they won, and a bowling
-- score. At most one game every 20 seconds per member.
CREATE OR REPLACE FUNCTION public.seven_oaks_game(p_won BOOLEAN, p_bowling INT)
RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me UUID := auth.uid();
  v_row public.seven_oaks_stats;
BEGIN
  IF v_me IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public.seven_oaks_stats (user_id) VALUES (v_me) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO v_row FROM public.seven_oaks_stats WHERE user_id = v_me FOR UPDATE;
  IF v_row.last_game IS NULL OR v_row.last_game < NOW() - INTERVAL '20 seconds' THEN
    UPDATE public.seven_oaks_stats
      SET games = games + 1,
          wins = wins + CASE WHEN COALESCE(p_won, FALSE) THEN 1 ELSE 0 END,
          last_game = NOW(),
          updated_at = NOW()
      WHERE user_id = v_me
      RETURNING * INTO v_row;
    IF p_bowling IS NOT NULL AND p_bowling BETWEEN 0 AND 300 THEN
      INSERT INTO public.seven_oaks_bowling (user_id, score) VALUES (v_me, p_bowling);
    END IF;
  END IF;
  RETURN json_build_object('visit_days', v_row.visit_days, 'games', v_row.games, 'wins', v_row.wins);
END;
$$;

-- The leaderboard week starts Friday at 7 PM Pacific (when Friday night starts).
CREATE OR REPLACE FUNCTION public.seven_oaks_week_start(p_at TIMESTAMPTZ)
RETURNS TIMESTAMPTZ
LANGUAGE sql STABLE
AS $$
  SELECT ((date_trunc('week', (p_at AT TIME ZONE 'America/Los_Angeles') - INTERVAL '4 days 19 hours')
           + INTERVAL '4 days 19 hours') AT TIME ZONE 'America/Los_Angeles');
$$;

-- Top bowlers this week (each member's best game), and last week's champion.
CREATE OR REPLACE FUNCTION public.seven_oaks_board()
RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER STABLE
SET search_path = public
AS $$
DECLARE
  v_start TIMESTAMPTZ := public.seven_oaks_week_start(NOW());
  v_top JSON;
  v_champ JSON;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NULL; END IF;
  SELECT COALESCE(json_agg(t ORDER BY t.score DESC, t.first_at), '[]'::JSON) INTO v_top FROM (
    SELECT p.username, MAX(b.score) AS score, MIN(b.played_at) AS first_at
      FROM public.seven_oaks_bowling b
      JOIN public.profiles p ON p.user_id = b.user_id
     WHERE b.played_at >= v_start
     GROUP BY p.username
     ORDER BY MAX(b.score) DESC, MIN(b.played_at)
     LIMIT 5
  ) t;
  SELECT json_build_object('user_id', b.user_id, 'username', p.username, 'score', b.score) INTO v_champ
    FROM public.seven_oaks_bowling b
    JOIN public.profiles p ON p.user_id = b.user_id
   WHERE b.played_at >= v_start - INTERVAL '7 days' AND b.played_at < v_start
   ORDER BY b.score DESC, b.played_at
   LIMIT 1;
  RETURN json_build_object('top', v_top, 'champion', v_champ);
END;
$$;

REVOKE ALL ON FUNCTION public.seven_oaks_visit() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.seven_oaks_game(BOOLEAN, INT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.seven_oaks_board() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seven_oaks_visit() TO authenticated;
GRANT EXECUTE ON FUNCTION public.seven_oaks_game(BOOLEAN, INT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.seven_oaks_board() TO authenticated;

-- ---------- 5. Friday night reminders ----------------------------------------------
-- Sends each member who asked a bell notification (and a phone notification
-- if they turned those on), at most once per Friday. Only the server job can
-- call it.
CREATE OR REPLACE FUNCTION public.seven_oaks_send_reminders()
RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today DATE := (NOW() AT TIME ZONE 'America/Los_Angeles')::DATE;
  v_count INT := 0;
  r RECORD;
BEGIN
  FOR r IN
    SELECT user_id FROM public.seven_oaks_reminders
     WHERE last_sent IS DISTINCT FROM v_today
  LOOP
    BEGIN
      INSERT INTO public.notifications (user_id, type, title, body, action_url)
        VALUES (r.user_id, 'seven_oaks_event', 'Friday Night at Seven Oaks starts soon',
                'Trivia on the stage at 7 PM Pacific, then DJ night and the bowling tournament.', '/lobby');
      BEGIN
        PERFORM public.send_push(r.user_id, 'Friday Night at Seven Oaks starts soon',
                'Trivia on the stage at 7 PM Pacific. See you there.', '/lobby', 'seven_oaks_event');
      EXCEPTION WHEN OTHERS THEN
        NULL; -- phone notifications are not set up: the bell notification is enough
      END;
      UPDATE public.seven_oaks_reminders SET last_sent = v_today WHERE user_id = r.user_id;
      v_count := v_count + 1;
    EXCEPTION WHEN OTHERS THEN
      NULL; -- skip this member, keep going
    END;
  END LOOP;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.seven_oaks_send_reminders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.seven_oaks_send_reminders() TO service_role;

-- Check: expect tables = 3 and functions = 5.
SELECT
  (SELECT count(*) FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name IN ('seven_oaks_stats', 'seven_oaks_bowling', 'seven_oaks_reminders')) AS tables,
  (SELECT count(*) FROM pg_proc
    WHERE proname IN ('seven_oaks_visit', 'seven_oaks_game', 'seven_oaks_week_start', 'seven_oaks_board', 'seven_oaks_send_reminders')) AS functions;
