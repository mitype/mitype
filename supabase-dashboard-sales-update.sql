-- Command Center: update book sales and remove ShopMy uploader wording.
-- Run once in the Supabase SQL editor. Safe to re-run.
--
-- Sales are lifetime processed units from KDP Reports > Orders (Jan 2024 to Dec 8, 2026):
--   Society 3 (print), The Timeline 80s 1, 90s 1, 2000s 1 (all print),
--   The Taste Buddz Cook Book 3 (eBook). Total 9.
-- KDP shows paperback orders a few days after they are placed.
--
-- Only these keys are changed: salesAsOf, bookSales, tasks, ideas, briefing.
-- Social numbers, links and everything else are left as they are.

UPDATE public.dashboard_content
SET content =
      jsonb_set(
      jsonb_set(
      jsonb_set(
      jsonb_set(
      jsonb_set(content,
        '{salesAsOf}', '"Dec 8"'::jsonb),
        '{bookSales}', $json$[
          {"title": "Society", "units": 3},
          {"title": "The Timeline: 80s", "units": 1},
          {"title": "The Timeline: 90s", "units": 1},
          {"title": "The Timeline: 2000s", "units": 1},
          {"title": "The Taste Buddz Cook Book (eBook)", "units": 3}
        ]$json$::jsonb),
        '{tasks}', $json$[
          "Post the launch posts for both Timeline books",
          "Stage 4 videos as drafts on TikTok, Instagram, Facebook",
          "Connect YouTube and X to the dashboard"
        ]$json$::jsonb),
        '{ideas}', COALESCE(
          (SELECT jsonb_agg(i) FROM jsonb_array_elements(content->'ideas') i WHERE i->>'id' <> 'xmas-shop'),
          '[]'::jsonb)),
        '{briefing}', $json$[
          "All three Timeline books and Society are live on Amazon.",
          "Lifetime KDP units as of Dec 8: 9 (Society 3, Timeline 80s 1, 90s 1, 2000s 1, Taste Buddz Cook Book eBook 3).",
          "Instagram has 5,071 followers and TikTok about 3K. Most views come from people who do not follow you yet, so new posts reach new audiences."
        ]$json$::jsonb),
    updated_at = now()
WHERE id = 'main';

-- Check: sales rows and the leftover idea count (xmas-shop should be gone).
SELECT content->>'salesAsOf' AS sales_as_of,
       jsonb_array_length(content->'bookSales') AS books,
       jsonb_array_length(content->'ideas') AS ideas
  FROM public.dashboard_content WHERE id = 'main';
