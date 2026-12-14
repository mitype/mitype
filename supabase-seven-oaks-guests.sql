-- Seven Oaks guest list: lets chosen members into the club before it opens to
-- everyone, WITHOUT making them admins (admin also opens the Admin menu and
-- other admin tools). Remove a row to take their access away.
-- Run in the Supabase SQL editor.

CREATE TABLE IF NOT EXISTS public.seven_oaks_guests (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  added_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Nobody can read or change the list from the app. Only the check below can see it.
ALTER TABLE public.seven_oaks_guests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.seven_oaks_guests FROM anon, authenticated;

-- "Am I on the guest list?" for the signed in member (true or false only).
CREATE OR REPLACE FUNCTION public.seven_oaks_is_guest()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.seven_oaks_guests WHERE user_id = auth.uid());
$$;
REVOKE ALL ON FUNCTION public.seven_oaks_is_guest() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seven_oaks_is_guest() TO authenticated;

-- Add @SHEWILLEVOLVE (matches the username in any capitals).
INSERT INTO public.seven_oaks_guests (user_id)
SELECT user_id FROM public.profiles WHERE lower(username) = lower('SHEWILLEVOLVE')
ON CONFLICT (user_id) DO NOTHING;

-- Check: should list one row, with her subscription status (the club also needs an active or trialing membership).
SELECT g.user_id, p.username, s.status AS subscription_status
FROM public.seven_oaks_guests g
JOIN public.profiles p ON p.user_id = g.user_id
LEFT JOIN public.subscriptions s ON s.user_id = g.user_id;

-- To remove her access later (run this line when you are ready):
-- DELETE FROM public.seven_oaks_guests WHERE user_id = (SELECT user_id FROM public.profiles WHERE lower(username) = lower('SHEWILLEVOLVE'));
