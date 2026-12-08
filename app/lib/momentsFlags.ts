// Release switch for MI Moments.
// While false, only admins can see the entry points and open /moments,
// so the feature can be tested on the live site before the announcement.
// Set to true (and push) when the announcement is ready.
export const MOMENTS_LIVE = true;

// Release switch for the profile banner announcement modal.
export const BANNERS_LIVE = true;

// Release switch for the Top Friends announcement modal.
export const TOP_FRIENDS_LIVE = true;

// Release switch for The Book Club. While false, only admins can see the
// entry points and open /book-club, so it can be tested on the live site
// before members see it. Run supabase-book-club.sql first, then set this to
// true (and push) when you are ready to launch.
export const BOOK_CLUB_LIVE = false;
