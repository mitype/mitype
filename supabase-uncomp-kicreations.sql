-- ============================================================
-- Remove complimentary access for @kicreations
-- ============================================================
-- Puts @kicreations back behind the paywall. Her account and data are
-- kept. On her next page load she is sent to /subscription and must pay
-- in PayPal to get access back. Once she pays, the PayPal webhook sets
-- her to 'active' automatically. Per supabase-comp-kicreations.sql, she
-- is removed from the Founders 50 automatically.
--
-- Run once in the Supabase SQL editor. Safe to re-run.
-- ============================================================

UPDATE public.subscriptions
   SET is_comped = FALSE,
       status = 'canceled',
       current_period_end = NULL,
       updated_at = NOW()
 WHERE user_id = (SELECT user_id FROM public.profiles
                   WHERE lower(username) = 'kicreations');

-- ---------- Check -----------------------------------------------------
-- Expect: status = canceled, is_comped = false.
SELECT p.username, s.status, s.is_comped, s.current_period_end,
       p.founders_50_opted_in AS opted_in, p.is_referrer AS referrer
  FROM public.profiles p
  JOIN public.subscriptions s ON s.user_id = p.user_id
 WHERE lower(p.username) = 'kicreations';
