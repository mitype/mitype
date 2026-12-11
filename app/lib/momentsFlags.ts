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
// before members see it. Live now: run supabase-book-club.sql and
// supabase-book-club-announcement.sql before pushing.
export const BOOK_CLUB_LIVE = true;

// Release switch for The Lobby (/lobby, the 3D hangout). While false, only
// admins can open it or see its entry points (the Community menu and the
// dashboard's Explore list). Keep this false until the owner says it is ready.
export const LOBBY_LIVE = false;
