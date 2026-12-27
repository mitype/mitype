'use client';
import { hasActiveAccess } from '../lib/access';
import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { DashboardSkeleton } from '../components/Skeleton';
import { DailySparkCard } from '../components/DailySparkCard';
import { WeeklyPromptCard } from '../components/WeeklyPromptCard';
import { Coachmark } from '../components/Coachmark';
import { ProfileCompleteness } from '../components/ProfileCompleteness';
import { ProfileStatsCard } from '../components/ProfileStatsCard';
import { ShareMitypeButton } from '../components/ShareMitypeButton';
import { InviteSharePanel } from '../components/InviteSharePanel';
import { UnreadBadge } from '../components/UnreadBadge';
import { useUnreadCounts } from '../lib/useUnreadCounts';
import { Avatar } from '../components/Avatar';
import { SiteNav } from '../components/SiteNav';
import { hasNewSince } from '../lib/lastSeen';
import { liquidGlass } from '../lib/liquidGlass';
import { BlackSheepUniversityAnnouncementModal } from '../components/BlackSheepUniversityAnnouncementModal';
import { AmazonMasterclassAnnouncementModal } from '../components/AmazonMasterclassAnnouncementModal';
import { CottageBakeryAnnouncementModal } from '../components/CottageBakeryAnnouncementModal';
import { MomentsAnnouncementModal } from '../components/MomentsAnnouncementModal';
import { BannerAnnouncementModal } from '../components/BannerAnnouncementModal';
import { MOMENTS_LIVE, BANNERS_LIVE, TOP_FRIENDS_LIVE, BOOK_CLUB_LIVE, LOBBY_LIVE } from '../lib/momentsFlags';
import { TopFriendsAnnouncementModal } from '../components/TopFriendsAnnouncementModal';
import { BookClubAnnouncementModal } from '../components/BookClubAnnouncementModal';
import { PushAnnouncementModal } from '../components/PushAnnouncementModal';
import { PUSH_ANNOUNCE_LIVE } from '../lib/pushFlags';
import { SignalHubs } from '../components/SignalHubs';
import { getTheme, THEME_EVENT, type Theme } from '../lib/theme';
import { FeatureInfoButton } from '../components/FeatureInfoButton';
import { FeatureInfoAnnouncement } from '../components/FeatureInfoAnnouncement';

export default function Dashboard() {
  const [user, setUser] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [shareOpen, setShareOpen] = useState(false);
  // True when this user has wave videos posted in the last 24h.
  // Drives the glowing bronze outline around their dashboard avatar.
  const [hasFreshWave, setHasFreshWave] = useState(false);
  // "New content since last visit" flags for the Wave Feed and Current
  // dashboard cards — light-blue and navy pulses respectively. Set
  // when the latest content in each feed is newer than the value
  // stored in localStorage under mitype-last-seen-*.
  const [waveHasNew, setWaveHasNew] = useState(false);
  const [currentHasNew, setCurrentHasNew] = useState(false);
  const [founders50IsSubscribed, setFounders50IsSubscribed] = useState(false);
  // Black Sheep University launch announcement - shown once per user,
  // gated by `black_sheep_university_announced_at IS NULL` on their
  // profile row. Dashboard is already subscriber-only (hard paywall
  // gate above), so every user who can reach this code is eligible.
  const [showBsuAnnouncement, setShowBsuAnnouncement] = useState(false);
  const [showAmazonAnnouncement, setShowAmazonAnnouncement] = useState(false);
  const [showCottageAnnouncement, setShowCottageAnnouncement] = useState(false);
  const [showMomentsAnnouncement, setShowMomentsAnnouncement] = useState(false);
  const [showBannerAnnouncement, setShowBannerAnnouncement] = useState(false);
  const [showTopFriendsAnnouncement, setShowTopFriendsAnnouncement] = useState(false);
  const [showPushAnnouncement, setShowPushAnnouncement] = useState(false);
  const [showBookClubAnnouncement, setShowBookClubAnnouncement] = useState(false);
  const [theme, setThemeState] = useState<Theme>('default');
  useEffect(() => {
    const sync = () => setThemeState(getTheme());
    sync();
    window.addEventListener(THEME_EVENT, sync);
    return () => window.removeEventListener(THEME_EVENT, sync);
  }, []);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isOaksGuest, setIsOaksGuest] = useState(false);
  const router = useRouter();
  const { unread } = useUnreadCounts(user?.id);

  useEffect(() => {
    const getData = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.push('/login');
        return;
      }
      setUser(user);

      // Check if profile exists
      const { data: profile } = await supabase
        .from('profiles_directory')
        .select('*')
        .eq('user_id', user.id)
        .single();

      if (!profile) {
        // No profile yet — send to create profile
        router.push('/create-profile');
        return;
      }

      // Hard paywall gate. Users without an active or trialing
      // subscription (including anyone whose sub is paused, cancelled,
      // or expired) get bounced to /subscription. The dashboard and
      // every other authenticated surface is off-limits until they
      // subscribe again. RLS keeps their data safe server-side; this
      // is the UX bounce.
      const { data: sub } = await supabase
        .from('subscriptions')
        .select('status')
        .eq('user_id', user.id)
        .maybeSingle();
      const subscribed = hasActiveAccess(sub?.status);
      if (!subscribed) {
        router.push('/subscription');
        return;
      }

      setProfile(profile);

      // Live subscription status for ProfileCompleteness (Founders 50
      // step) and the opt-in modal below. We already fetched `sub` for
      // the hard paywall gate above, so reuse it here instead of
      // re-querying — this also means it's always set (not just for
      // first-time users), fixing a bug where returning users who'd
      // already seen the modal never got this value populated and so
      // always showed as "not subscribed" to ProfileCompleteness.
      setFounders50IsSubscribed(subscribed);

      // Check whether the user has wave videos in the last 24h so we
      // can light up the avatar as a one-tap entry to their own Wave.
      try {
        const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        const { count } = await supabase
          .from('wave_videos')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', user.id)
          .eq('is_removed', false)
          .gte('created_at', since);
        setHasFreshWave((count ?? 0) > 0);
      } catch {
        // Non-fatal.
      }

      setIsAdmin(!!profile.is_admin);
      void supabase.rpc('seven_oaks_is_guest').then(({ data: g }) => setIsOaksGuest(g === true));

      // Black Sheep University launch announcement, same one-time
      // pattern as Founders 50 above.
      if (!profile.black_sheep_university_announced_at) {
        setShowBsuAnnouncement(true);
      } else if (!profile.amazon_masterclass_announced_at) {
        // Amazon Seller Masterclass launch, same one-time pattern.
        setShowAmazonAnnouncement(true);
      } else if (!profile.cottage_bakery_announced_at) {
        // Cottage Bakery Masterclass launch, same one-time pattern.
        setShowCottageAnnouncement(true);
      } else if (MOMENTS_LIVE && !profile.moments_announced_at) {
        // MI Moments launch, same one-time pattern. Only after the
        // release flag is switched on.
        setShowMomentsAnnouncement(true);
      } else if (BANNERS_LIVE && 'banner_announced_at' in profile && !profile.banner_announced_at) {
        // Profile banners launch, same one-time pattern. Skipped until the
        // banner SQL has run (the column is missing before that).
        setShowBannerAnnouncement(true);
      } else if (TOP_FRIENDS_LIVE && 'top_friends_announced_at' in profile && !profile.top_friends_announced_at) {
        // Top Friends launch, same one-time pattern. Skipped until the
        // Top Friends announcement SQL has run (the column is missing before that).
        setShowTopFriendsAnnouncement(true);
      } else if (BOOK_CLUB_LIVE && 'book_club_announced_at' in profile && !profile.book_club_announced_at) {
        // Book Club launch, same one-time pattern. Skipped until the
        // Book Club announcement SQL has run (the column is missing before that).
        setShowBookClubAnnouncement(true);
      } else if (PUSH_ANNOUNCE_LIVE && !profile.push_announced_at) {
        // Phone notifications announcement, same one-time pattern.
        setShowPushAnnouncement(true);
      }

      // Fetch the newest wave video timestamp + newest current post
      // timestamp so the dashboard can decide whether to pulse the
      // Wave Feed / The Current cards. We exclude this user's own
      // posts — no point pulsating "new content" for something you
      // just posted yourself.
      try {
        const [waveRes, currentRes] = await Promise.all([
          supabase
            .from('wave_videos')
            .select('created_at')
            .eq('is_removed', false)
            .neq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(1),
          supabase
            .from('currents')
            .select('created_at')
            .eq('is_removed', false)
            .is('parent_id', null)
            .neq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(1),
        ]);
        const latestWaveAt = waveRes.data?.[0]?.created_at ?? null;
        const latestCurrentAt = currentRes.data?.[0]?.created_at ?? null;
        setWaveHasNew(hasNewSince('wave', latestWaveAt));
        setCurrentHasNew(hasNewSince('currents', latestCurrentAt));
      } catch {
        // Non-fatal — cards just won't pulse this session.
      }

      setLoading(false);
    };
    getData();
  }, []);

  if (loading) return <DashboardSkeleton />;

  return (
    <main style={{
      minHeight: '100vh',
      background: 'linear-gradient(180deg, var(--brand-personal-bg-cream) 0%, var(--brand-personal-bg-cream-deep) 100%)',
      fontFamily: "'Helvetica Neue', Arial, sans-serif",
      padding: '0 0 80px 0',
    }}>

      <Coachmark storageKey="mitype-coachmark-dashboard-v1" title="Welcome to Mitype">
        This is your home base. Your <strong>Daily Spark</strong> and the
        <strong> Weekly Prompt</strong> live here. Explore the nav above to
        discover people, browse Spotlight, or check Messages.
      </Coachmark>

      {/* Quick tip about the new universal swipe-back gesture. */}
      <Coachmark
        storageKey="mitype-coachmark-swipe-back-v1"
        title="New gesture"
        placement="bottom-right"
        delay={1800}
        duration={9000}
      >
        Swipe <strong>left</strong> on any page to go back to where you came from. Works everywhere except this dashboard.
      </Coachmark>

      {/* "What's new" coachmark — drops in on the user's next login
          and fades after 10s. Bump the v suffix in the storageKey
          whenever there's a big new drop.
          v3 announces groups + rooms + 3 more games. */}
      <Coachmark
        storageKey="mitype-coachmark-homegoods-v1"
        title="🏡 Mi Home Goods is here"
        placement="top"
        delay={1200}
        duration={12000}
      >
        Buy and sell directly with your Mitype community. Furniture, electronics, vintage finds, free stuff. Open the menu and tap Mi Home Goods to browse or list anything.
      </Coachmark>

      <SiteNav userId={user?.id} />

      {/* Main Content */}
      <div style={{ maxWidth: 900, margin: '0 auto', padding: '32px 24px' }}>

        {/* Welcome — when this user has Wave videos in the last 24h,
            their avatar lights up with a bronze glow. Tapping it goes
            straight into their own Wave feed (just their videos). */}
        <div style={{
          marginBottom: 28,
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          flexWrap: 'wrap',
        }}>
          {hasFreshWave ? (
            <Link
              href={`/wave?user=${encodeURIComponent(user?.id ?? '')}`}
              aria-label="Watch your Wave videos"
              style={{
                display: 'inline-block',
                padding: 4,
                borderRadius: '50%',
                background: 'linear-gradient(135deg, var(--brand-personal) 0%, var(--brand-personal-light) 50%, var(--brand-personal) 100%)',
                boxShadow: '0 0 20px rgba(200,149,108,0.55)',
                animation: 'mitype-dashboard-freshwave 2.4s ease-in-out infinite',
                flexShrink: 0,
                textDecoration: 'none',
              }}
            >
              <div style={{
                width: 64,
                height: 64,
                borderRadius: '50%',
                border: '2.5px solid white',
                overflow: 'hidden',
                background: 'var(--brand-personal-bg-pale)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxSizing: 'border-box',
              }}>
                <Avatar
                  src={profile?.avatar_url}
                  alt="Your profile photo"
                  width={64}
                  height={64}
                  fallbackFontSize={28}
                  sizes="64px"
                />
              </div>
            </Link>
          ) : (
            <div style={{
              width: 64,
              height: 64,
              borderRadius: '50%',
              border: '3px solid white',
              overflow: 'hidden',
              background: 'var(--brand-personal-bg-pale)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 4px 14px rgba(0,0,0,0.08)',
              flexShrink: 0,
              boxSizing: 'border-box',
            }}>
              <Avatar
                src={profile?.avatar_url}
                alt="Your profile photo"
                width={64}
                height={64}
                fallbackFontSize={28}
                sizes="64px"
              />
            </div>
          )}
          <div style={{ flex: 1, minWidth: 220 }}>
            <h1 style={{
              fontSize: 30,
              fontWeight: 900,
              color: 'var(--brand-text-primary)',
              letterSpacing: '-0.8px',
              marginBottom: 4,
              marginTop: 0,
              lineHeight: 1.15,
            }}>
              Welcome back, <span style={{ color: 'var(--brand-personal)' }}>@{profile?.username}</span>
            </h1>
            <p style={{ color: 'var(--brand-personal-text-light)', fontSize: 14, margin: 0, lineHeight: 1.45 }}>
              {hasFreshWave
                ? 'Your Wave is live. Tap your avatar to watch your own videos.'
                : "Here's what's happening on your Mitype profile."}
            </p>
          </div>
        </div>
        <style>{`
          @keyframes mitype-dashboard-freshwave {
            0%, 100% { box-shadow: 0 0 20px rgba(200,149,108,0.55); }
            50% { box-shadow: 0 0 32px rgba(200,149,108,0.85); }
          }
          /* Pulsating rim around the Wave Feed / Current cards when
             there's new content since the user's last visit. Two
             tones so each feed reads distinctly in peripheral vision:
             light-blue for Wave (56,189,248), navy for The Current
             (30,58,138). Animation is a soft glow expansion — quick
             enough to catch the eye, slow enough to not feel needy. */
          @keyframes mitype-pulse-wave {
            0%, 100% { box-shadow: 0 0 0 rgba(56,189,248,0.0); }
            50%      { box-shadow: 0 0 0 6px rgba(56,189,248,0.28); }
          }
          @keyframes mitype-pulse-current {
            0%, 100% { box-shadow: 0 0 0 rgba(30,58,138,0.0); }
            50%      { box-shadow: 0 0 0 6px rgba(30,58,138,0.32); }
          }
          .mitype-pulse-wave    { animation: mitype-pulse-wave    1.8s ease-in-out infinite; }
          .mitype-pulse-current { animation: mitype-pulse-current 1.8s ease-in-out infinite; }
          @media (prefers-reduced-motion: reduce) {
            .mitype-pulse-wave, .mitype-pulse-current { animation: none; }
          }
        `}</style>

        {/* Profile completeness — nudge users to fill in the gaps */}
        <ProfileCompleteness profile={profile} isSubscribed={founders50IsSubscribed} />

        {/* Quick stats — your week at a glance */}
        <ProfileStatsCard userId={user?.id} />

        {/* Share-with-friends invite — opens the multi-platform share panel. */}
        <button
          type="button"
          className="sig-tile"
          onClick={() => setShareOpen(true)}
          style={{
            // Full glass — this is the single hero CTA on the dashboard,
            // so the expensive backdrop-filter is worth it here.
            ...liquidGlass({ tone: 'warm', radius: 20 }),
            width: '100%',
            padding: '20px 24px',
            marginBottom: 32,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            textAlign: 'left',
            fontFamily: 'inherit',
          }}
        >
          <div
            aria-hidden="true"
            style={{
              width: 48,
              height: 48,
              borderRadius: 14,
              background: 'linear-gradient(135deg, var(--brand-personal) 0%, #a07452 100%)',
              color: 'white',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 22,
              flexShrink: 0,
            }}
          >
            💌
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ color: 'var(--brand-text-primary)', fontSize: 15, fontWeight: 800, margin: '0 0 3px', letterSpacing: '-0.2px' }}>
              Invite a creative friend
            </p>
            <p style={{ color: 'var(--brand-personal-text-mid)', fontSize: 13, margin: 0, lineHeight: 1.4 }}>
              Share to Instagram, TikTok, Snapchat, X, Facebook, Threads, or text.
            </p>
          </div>
          <div aria-hidden="true" style={{ color: 'var(--brand-personal)', fontSize: 18, fontWeight: 800, flexShrink: 0 }}>
            →
          </div>
        </button>

        {profile?.username && (
          <InviteSharePanel
            username={profile.username}
            avatarUrl={profile.avatar_url ?? null}
            open={shareOpen}
            onClose={() => setShareOpen(false)}
          />
        )}

        {/* Daily Spark — one hand-picked profile per day with a tailored opener */}
        {user?.id && <DailySparkCard userId={user.id} />}

        {/* Weekly Creative Prompt — community thread of the week */}
        <WeeklyPromptCard />

        {/* Quick actions — grouped into two quiet sections so the
            surface area feels organized without hiding anything. Cards
            are slim: no emoji, a 3px brand-accent stripe on the left
            indicates which family the destination belongs to (bronze
            personal, purple business, green Mi Home Goods, slate
            account). Tighter padding + smaller minmax lets more cards
            fit per row on every breakpoint. */}
        {(() => {
          // Map of href → display config. Keeping this as a single source
          // of truth means we can re-order or reshuffle sections cheaply.
          type ActionTone = 'personal' | 'business' | 'market' | 'account' | 'wave' | 'current';
          // Order rationale (per user request):
          //   Discover Creators → The Wave Feed → The Current
          //     — putting the two feed entries directly under Discover
          //       so returning users find them first.
          //   Messages → Spotlight
          //     — Spotlight is a discovery surface; it belongs near
          //       Discover / feeds but the user asked for it under
          //       Messages so the account-adjacent surface reads as
          //       "conversations, then portfolios."
          const explore: Array<{
            label: string; desc: string; href: string; tone: ActionTone;
            pulse?: boolean;
          }> = [
            { label: 'Discover Creators', desc: 'Browse profiles and connect by craft and city.',         href: '/discover',     tone: 'personal' },
            ...((MOMENTS_LIVE || isAdmin)
              ? [{ label: 'MI Moments', desc: 'Spin through photos from the community.', href: '/moments', tone: 'personal' as ActionTone }]
              : []),
            ...((BOOK_CLUB_LIVE || isAdmin)
              ? [{ label: 'The Book Club', desc: 'Browse books by Mitype authors and share your own.', href: '/book-club', tone: 'personal' as ActionTone }]
              : []),
            // Seven Oaks (the 3D social club): admins only until LOBBY_LIVE is turned on.
            ...((LOBBY_LIVE || isAdmin || isOaksGuest)
              ? [{ label: 'Seven Oaks', desc: 'Our 3D social club. Walk in, play games and talk live.', href: '/lobby', tone: 'personal' as ActionTone }]
              : []),
            { label: 'The Wave Feed',     desc: 'Scrolling video feed. Watch, like, and post your own.', href: '/wave',         tone: 'wave',    pulse: waveHasNew },
            { label: 'The Current',       desc: 'Text drops, replies, and rich entity embeds.',          href: '/currents',     tone: 'current', pulse: currentHasNew },
            { label: 'Messages',          desc: 'Your conversations, groups, and rooms.',                 href: '/messages',     tone: 'personal' },
            { label: 'Spotlight',         desc: 'Portfolio work from the community.',                     href: '/spotlight',    tone: 'personal' },
            { label: 'Small Businesses',  desc: 'Discover small businesses on Mitype.',                   href: '/businesses',   tone: 'business' },
            { label: 'Brand Deals',       desc: 'Paid creator briefs from Mitype small businesses.',      href: '/brand-deals',  tone: 'business' },
            { label: 'Collab Board',      desc: 'Creator to creator project briefs. Post or apply.',      href: '/collab',       tone: 'personal' },
            { label: 'Local Meetups',     desc: 'In person creator meetups near you.',                    href: '/meetups',      tone: 'market'   },
            { label: 'Project Rooms',     desc: 'Shared workspaces with tasks for teaming up.',           href: '/projects',     tone: 'personal' },
            { label: 'Mi Home Goods',     desc: 'Buy and sell with your Mitype community.',               href: '/home-goods',   tone: 'market'   },
          ];
          const account: Array<{
            label: string; desc: string; href: string; tone: ActionTone;
          }> = [
            { label: 'My Profile',    desc: 'See how others see you.',           href: `/profile/${profile?.username}`, tone: 'account' },
            { label: 'Edit Profile',  desc: 'Update info, photos, and prompts.', href: '/edit-profile',                  tone: 'account' },
            { label: 'Subscription',  desc: 'Manage your plan.',                 href: '/subscription',                  tone: 'account' },
          ];

          const ACCENT: Record<ActionTone, string> = {
            personal: 'var(--brand-personal)',
            business: 'var(--brand-business)',
            market:   'var(--brand-market)',
            account:  'var(--brand-personal-text-light)',
            wave:     '#38bdf8',  // light blue
            current:  '#1e3a8a',  // dark blue (navy)
          };
          const BORDER: Record<ActionTone, string> = {
            personal: 'rgba(200,149,108,0.22)',
            business: 'rgba(139,92,246,0.22)',
            market:   'rgba(21,128,61,0.22)',
            account:  'rgba(168,146,120,0.22)',
            wave:     'rgba(56,189,248,0.32)',
            current:  'rgba(30,58,138,0.32)',
          };

          // Plain functions, not components: a component created here is rebuilt on
          // every update, which can swallow a tap.
          function actionCard(a: { label: string; desc: string; href: string; tone: ActionTone; pulse?: boolean }) {
            const isPulsing = !!a.pulse;
            // Lite glass — 10 cards on the page, so backdrop-filter would
            // start to bite scroll perf. Lite gives the glass look
            // (specular border shine + inset shadows + tint) for free.
            const glass = liquidGlass({ tone: 'clear', radius: 14, variant: 'lite' });
            return (
              <Link
                key={a.href}
                href={a.href}
                className={isPulsing ? `sig-tile mitype-pulse-${a.tone}` : 'sig-tile'}
                style={{
                  ...glass,
                  // Pulsing state overrides the glass border with the
                  // tone accent so the "NEW" ring reads clearly.
                  border: isPulsing
                    ? `2px solid ${ACCENT[a.tone]}`
                    : glass.border,
                  padding: '14px 16px 14px 18px',
                  textDecoration: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  position: 'relative',
                  transition: 'transform 0.12s, box-shadow 0.12s, border-color 0.2s',
                }}
              >
                {/* Left brand-accent stripe — replaces the icon */}
                <span aria-hidden="true" style={{
                  position: 'absolute',
                  left: 0, top: 14, bottom: 14,
                  width: 3,
                  borderRadius: 2,
                  background: ACCENT[a.tone],
                }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h3 style={{
                    fontSize: 14,
                    fontWeight: 800,
                    color: 'var(--brand-text-primary)',
                    margin: 0,
                    letterSpacing: '-0.2px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    lineHeight: 1.2,
                  }}>
                    {a.label}
                    {a.href === '/messages' && (
                      <UnreadBadge count={unread.total} size="md" />
                    )}
                    {isPulsing && (
                      <span style={{
                        marginLeft: 8,
                        fontSize: 10,
                        fontWeight: 900,
                        letterSpacing: '0.8px',
                        color: 'white',
                        background: ACCENT[a.tone],
                        padding: '2px 7px',
                        borderRadius: 100,
                        textTransform: 'uppercase',
                      }}>
                        New
                      </span>
                    )}
                  </h3>
                  <p style={{
                    color: 'var(--brand-personal-text-light)',
                    fontSize: 12,
                    margin: '3px 0 0',
                    lineHeight: 1.35,
                  }}>
                    {a.desc}
                  </p>
                </div>
                <span aria-hidden="true" style={{
                  color: ACCENT[a.tone], fontSize: 18, fontWeight: 800, flexShrink: 0,
                }}>
                  ›
                </span>
              </Link>
            );
          }

          function sectionLabel(children: React.ReactNode) {
            return (
              <p style={{
                margin: '0 0 10px',
                fontSize: 11,
                fontWeight: 800,
                color: 'var(--brand-personal-text-light)',
                letterSpacing: '1.4px',
                textTransform: 'uppercase',
              }}>
                {children}
              </p>
            );
          }

          const grid: React.CSSProperties = {
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
            gap: 10,
          };

          if (theme === 'signal') {
            const byHref = (h: string) => explore.find((e) => e.href === h);
            const SHORT: Record<string, string> = {
              '/wave': 'Scrolling video feed', '/moments': 'Photos from the community', '/book-club': 'Books by Mitype authors', '/currents': 'Text drops and embeds',
              '/spotlight': 'Portfolio work', '/discover': 'Find people by craft and city', '/messages': 'Chats, groups, rooms, and mini games',
              '/projects': 'Team workspaces and tasks', '/collab': 'Post or apply to briefs', '/meetups': 'In person, near you',
              '/businesses': 'Discover local brands', '/brand-deals': 'Paid creator briefs', '/home-goods': 'Buy and sell locally',
            };
            const COLOR: Record<string, string> = { wave: '#38bdf8', current: '#818cf8', business: '#a78bfa', market: '#4ade80', personal: '#d19f77', account: '#d19f77' };
            const mk = (hrefs: string[]) => hrefs
              .map(byHref)
              .filter((a): a is NonNullable<typeof a> => !!a)
              .map((a) => ({
                label: a.label, short: SHORT[a.href] ?? a.desc, href: a.href, color: COLOR[a.tone],
                pulse: a.pulse, badge: a.href === '/messages' ? unread.total : undefined,
              }));
            return (
              <SignalHubs
                hubs={[
                  { title: 'Watch + share', items: mk(['/wave', '/moments', '/book-club', '/currents', '/spotlight']) },
                  { title: 'Connect + create', items: mk(['/discover', '/messages', '/projects', '/collab', '/meetups']) },
                  { title: 'Business + market', items: mk(['/businesses', '/brand-deals', '/home-goods']) },
                ]}
                account={account.map((a) => ({ label: a.label, href: a.href }))}
              />
            );
          }

          return (
            <>
              <div style={{ marginBottom: 28 }}>
                {sectionLabel('Explore Mitype')}
                <div style={grid}>
                  {explore.map((a) => actionCard(a))}
                </div>
              </div>
              <div style={{ marginBottom: 36 }}>
                {sectionLabel('Account')}
                <div style={grid}>
                  {account.map((a) => actionCard(a))}
                </div>
              </div>
            </>
          );
        })()}

        {/* Profile summary */}
        <div className="sig-tile" style={{
          background: 'var(--sig-card)',
          border: '1px solid var(--sig-line)',
          borderRadius: 24,
          padding: '32px',
        }}>
          <h2 style={{
            fontSize: 20,
            fontWeight: 800,
            color: 'var(--brand-text-primary)',
            marginBottom: 20,
          }}>
            Your Profile
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24 }}>
            <div>
              <p style={{ color: 'var(--brand-personal-text-light)', fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 4 }}>Username</p>
              <p style={{ color: 'var(--brand-text-primary)', fontWeight: 700 }}>@{profile?.username}</p>
            </div>
            <div>
              <p style={{ color: 'var(--brand-personal-text-light)', fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 4 }}>ZIP Code</p>
              <p style={{ color: 'var(--brand-text-primary)', fontWeight: 700 }}>{profile?.zip_code || 'Not set'}</p>
            </div>
            <div>
              <p style={{ color: 'var(--brand-personal-text-light)', fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 4 }}>Categories</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {profile?.categories?.map((cat: string) => (
                  <span key={cat} style={{
                    background: 'rgba(200,149,108,0.1)',
                    border: '1px solid rgba(200,149,108,0.2)',
                    color: 'var(--brand-personal)',
                    padding: '4px 12px',
                    borderRadius: 100,
                    fontSize: 12,
                    fontWeight: 600,
                  }}>
                    {cat}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

      </div>

      {/* Only one announcement modal is on screen at a time. */}
      {showBsuAnnouncement && user?.id && (
        <BlackSheepUniversityAnnouncementModal
          userId={user.id}
          onDismiss={() => setShowBsuAnnouncement(false)}
        />
      )}
      {!showBsuAnnouncement && showAmazonAnnouncement && user?.id && (
        <AmazonMasterclassAnnouncementModal
          userId={user.id}
          onDismiss={() => setShowAmazonAnnouncement(false)}
        />
      )}
      {!showBsuAnnouncement && !showAmazonAnnouncement && !showCottageAnnouncement && !showMomentsAnnouncement && showPushAnnouncement && user?.id && (
        <PushAnnouncementModal
          userId={user.id}
          onDismiss={() => setShowPushAnnouncement(false)}
        />
      )}
      {!showBsuAnnouncement && !showAmazonAnnouncement && !showCottageAnnouncement && !showMomentsAnnouncement && !showBannerAnnouncement && !showTopFriendsAnnouncement && showBookClubAnnouncement && user?.id && (
        <BookClubAnnouncementModal
          userId={user.id}
          onDismiss={() => setShowBookClubAnnouncement(false)}
        />
      )}
      {!showBsuAnnouncement && !showAmazonAnnouncement && !showCottageAnnouncement && !showMomentsAnnouncement && !showBannerAnnouncement && showTopFriendsAnnouncement && user?.id && (
        <TopFriendsAnnouncementModal
          userId={user.id}
          onDismiss={() => setShowTopFriendsAnnouncement(false)}
        />
      )}
      {!showBsuAnnouncement && !showAmazonAnnouncement && !showCottageAnnouncement && !showMomentsAnnouncement && showBannerAnnouncement && user?.id && (
        <BannerAnnouncementModal
          userId={user.id}
          onDismiss={() => setShowBannerAnnouncement(false)}
        />
      )}
      {!showBsuAnnouncement && !showAmazonAnnouncement && !showCottageAnnouncement && showMomentsAnnouncement && user?.id && (
        <MomentsAnnouncementModal
          userId={user.id}
          onDismiss={() => setShowMomentsAnnouncement(false)}
        />
      )}
      {!showBsuAnnouncement && !showAmazonAnnouncement && showCottageAnnouncement && user?.id && (
        <CottageBakeryAnnouncementModal
          userId={user.id}
          onDismiss={() => setShowCottageAnnouncement(false)}
        />
      )}
      <FeatureInfoButton featureKey="dashboard" />
      <FeatureInfoAnnouncement />
    </main>
  );
}