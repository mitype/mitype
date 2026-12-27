'use client';
// One responsive hamburger nav used on every page of the site.
//
// The layout: optional Back button + Mitype wordmark on the left,
// optional notification bell + hamburger button on the right. Tapping
// the hamburger reveals a vertical drawer listing every primary route
// (Dashboard, Discover, The Wave Feed, Spotlight, Weekly, Messages,
// Edit Profile, Sign Out). Same list, every page, every screen size —
// clean and predictable. Subscription is intentionally not in the
// drawer — it surfaces on the dashboard welcome instead.
//
// Why hamburger on desktop too: the messages page especially gets
// crowded with horizontal links + back button + brand + actions all
// competing for space. A pure hamburger pattern eliminates that
// every-page sizing battle and gives users one consistent menu.

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { BackButton } from './BackButton';
import { NotificationBell } from './NotificationBell';
import { UnreadBadge } from './UnreadBadge';
import { useUnreadCounts } from '../lib/useUnreadCounts';
import { supabase } from '../lib/supabaseClient';
import { MOMENTS_LIVE, BOOK_CLUB_LIVE, LOBBY_LIVE } from '../lib/momentsFlags';
import { isActingAsOfficial, switchToOfficial, switchBackFromOfficial, clearOfficialReturn } from '../lib/officialProfile';
import { toast } from '../lib/toast';
import { PushNotificationsToggle } from './PushNotificationsToggle';
import { FeedbackToggle } from './FeedbackToggle';
import { ThemeToggle } from './ThemeToggle';
import { disablePush } from '../lib/pushNotifications';

interface Props {
  /** Pass this to enable the unread badge on the menu's dot and the
   *  Messages row + the notification bell. */
  userId?: string | null;
  showBack?: boolean;
  backFallbackHref?: string;
  /** When true, the back arrow always goes to backFallbackHref instead
   *  of popping history. Use this on pages where popping history would
   *  re-trigger a paywall redirect loop (e.g. /subscription). */
  backForceFallback?: boolean;
  /** Brand accent — 'bronze' (default) or 'purple' for business pages. */
  accent?: 'bronze' | 'purple';
  /** Whether to render the notification bell next to the hamburger.
   *  Default true when userId is present. */
  showBell?: boolean;
  /** Optional ' · business' suffix next to the mitype wordmark. */
  brandSuffix?: string;
  /** Hide the Sign Out row (e.g. on a public profile preview). */
  hideSignOut?: boolean;
}

export function SiteNav({
  userId,
  showBack = false,
  backFallbackHref = '/dashboard',
  backForceFallback = false,
  accent = 'bronze',
  showBell,
  brandSuffix,
  hideSignOut,
}: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { unread } = useUnreadCounts(userId ?? undefined);
  // Fetch the admin flag for the current user so we can conditionally
  // render the "Admin" nav link only for staff. RLS on the profiles
  // table already scopes reads, and this is a tiny query — safe to
  // fire on every mount.
  const [isAdmin, setIsAdmin] = useState(false);
  // On the Seven Oaks guest list (sees the club link without being an admin).
  const [isOaksGuest, setIsOaksGuest] = useState(false);
  // The "Mi Referrals" nav link shows for anyone with a referral role:
  // either the CMO(s) or a plain referrer. Everyone else has no idea
  // the option exists.
  const [canSeeReferrals, setCanSeeReferrals] = useState(false);
  // True only while an admin is signed in to the official profile. This
  // is private to the admin's own browser; nothing public shows it.
  const [actingOfficial, setActingOfficial] = useState(false);
  const [switching, setSwitching] = useState(false);
  useEffect(() => {
    Promise.resolve().then(() => setActingOfficial(isActingAsOfficial()));
  }, [userId]);

  async function handleOfficial(toOfficial: boolean) {
    if (switching) return;
    setSwitching(true);
    try {
      if (toOfficial) await switchToOfficial();
      else await switchBackFromOfficial();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not switch profiles.');
      setSwitching(false);
    }
  }
  useEffect(() => {
    if (!userId) { setIsAdmin(false); setIsOaksGuest(false); setCanSeeReferrals(false); return; }
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from('profiles')
        .select('is_admin, is_cmo, is_referrer')
        .eq('user_id', userId)
        .maybeSingle();
      if (!cancelled) {
        setIsAdmin(!!data?.is_admin);
        void supabase.rpc('seven_oaks_is_guest').then(({ data: g }) => { if (!cancelled) setIsOaksGuest(g === true); });
        setCanSeeReferrals(!!data?.is_cmo || !!data?.is_referrer);
      }
    })();
    return () => { cancelled = true; };
  }, [userId]);

  const accentColor = accent === 'purple' ? 'var(--brand-business)' : 'var(--brand-personal)';
  const accentText = accent === 'purple' ? 'var(--brand-business-deep)' : 'var(--brand-personal-text-mid)';
  const borderColor = accent === 'purple'
    ? 'rgba(139,92,246,0.18)'
    : 'rgba(200,149,108,0.15)';
  const bgColor = accent === 'purple' ? 'var(--sig-nav-bg-purple)' : 'var(--sig-nav-bg)';

  const wantsBell = (showBell ?? true) && !!userId;

  async function handleSignOut() {
    clearOfficialReturn();
    // Stop this phone receiving the signed-out member's notifications.
    await disablePush(userId ?? undefined);
    await supabase.auth.signOut();
    setOpen(false);
    router.push('/');
  }

  // Each drawer item renders as a soft, full-width pill — bronze (or
  // purple on business pages) tinted background, accent-colored text,
  // no emojis. Tight, professional, scannable. The unread badge for
  // Messages still tucks into the right edge.
  const pillBg = accent === 'purple' ? 'var(--sig-pill-bg-purple)' : 'var(--sig-pill-bg)';
  const pillBorder = accent === 'purple' ? 'var(--sig-pill-border-purple)' : 'var(--sig-pill-border)';
  const pillText = accent === 'purple' ? 'var(--brand-business-deep)' : 'var(--sig-pill-text)';

  // A plain function, not a component: a component created here is thrown away
  // and rebuilt on every update, which can swallow a tap.
  function navLink({
    href, label, badge, accent,
  }: {
    href: string;
    label: string;
    badge?: number;
    /** Optional small colored side indicator — matches the dashboard
     *  quick-action accent stripes. Pill background stays bronze so the
     *  drawer reads as one cohesive list. */
    accent?: string;
  }) {
    return (
      <Link
        href={href}
        onClick={() => setOpen(false)}
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '13px 20px',
          color: pillText,
          fontSize: 15,
          fontWeight: 700,
          textDecoration: 'none',
          borderRadius: 100,
          background: pillBg,
          border: `1px solid ${pillBorder}`,
          letterSpacing: '0.1px',
          overflow: 'hidden',
        }}
      >
        {accent && (
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: 8, top: 10, bottom: 10,
              width: 3,
              borderRadius: 2,
              background: accent,
            }}
          />
        )}
        <span style={{ marginLeft: accent ? 6 : 0 }}>{label}</span>
        {badge !== undefined && badge > 0 && (
          <span style={{ marginLeft: 'auto' }}>
            <UnreadBadge count={badge} />
          </span>
        )}
      </Link>
    );
  }

  // Collapsible menu groups. Keys are group ids; a group opens automatically
  // when the current page lives inside it.
  const pathname = usePathname() ?? '';
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  function renderGroup(key: string, label: string, prefixes: string[], children: React.ReactNode) {
    const containsCurrent = prefixes.some((p) => pathname === p || pathname.startsWith(p + '/'));
    const isOpen = openGroups[key] ?? containsCurrent;
    return (
      <div key={key} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <button
          type="button"
          onClick={() => setOpenGroups((m) => ({ ...m, [key]: !isOpen }))}
          aria-expanded={isOpen}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '13px 20px', color: pillText, fontSize: 15, fontWeight: 800,
            borderRadius: 100, background: 'transparent', border: `1px solid ${pillBorder}`,
            letterSpacing: '0.1px', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left',
          }}
        >
          <span>{label}</span>
          <span aria-hidden="true" style={{ fontSize: 13, transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}>▾</span>
        </button>
        {isOpen && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingLeft: 14 }}>
            {children}
          </div>
        )}
      </div>
    );
  }

  return (
    <nav
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 100,
        background: bgColor,
        backdropFilter: 'blur(10px)',
        borderBottom: `1px solid ${borderColor}`,
      }}
    >
      {actingOfficial && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, padding: '7px 14px', background: '#3b2d1f', color: '#f3dcc0', fontSize: 13, fontWeight: 700 }}>
          <span>You are on @mitype</span>
          <button
            type="button"
            onClick={() => handleOfficial(false)}
            disabled={switching}
            style={{ background: '#f3dcc0', color: '#3b2d1f', border: 'none', borderRadius: 100, padding: '4px 12px', fontSize: 12.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}
          >
            {switching ? 'Switching...' : 'Switch back'}
          </button>
        </div>
      )}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '14px 20px',
        gap: 10,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          {showBack && (
            <BackButton fallbackHref={backFallbackHref} forceFallback={backForceFallback} />
          )}
          <Link href="/dashboard" style={{
            fontSize: 22,
            fontWeight: 900,
            color: accentColor,
            letterSpacing: '-1px',
            textDecoration: 'none',
            whiteSpace: 'nowrap',
          }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon-192.png" alt="" aria-hidden="true" className="mt-sig-logo" />
            mitype
            {brandSuffix && (
              <span style={{ color: 'var(--brand-text-primary)' }}>{brandSuffix}</span>
            )}
          </Link>
        </div>

        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {wantsBell && userId && (
            <NotificationBell userId={userId} tone={accent} />
          )}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            style={{
              width: 40,
              height: 40,
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              color: accentText,
              padding: 6,
              borderRadius: 8,
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: 'inherit',
            }}
          >
            <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden="true">
              {open ? (
                <>
                  <path d="M7 7 L19 19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  <path d="M7 19 L19 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </>
              ) : (
                <>
                  <path d="M4 8 H22" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  <path d="M4 13 H22" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  <path d="M4 18 H22" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </>
              )}
            </svg>
            {!open && unread.total > 0 && (
              <span style={{
                position: 'absolute',
                top: 4,
                right: 4,
                width: 9,
                height: 9,
                background: accentColor,
                borderRadius: '50%',
                border: '2px solid var(--sig-card-solid)',
                boxSizing: 'content-box',
              }} />
            )}
          </button>
        </div>
      </div>

      {open && (
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          padding: '10px 16px 18px',
          gap: 8,
          borderTop: `1px solid ${borderColor}`,
          maxWidth: 720,
          margin: '0 auto',
          width: '100%',
        }}>
          {/* Always visible: the things people use every visit. */}
          {navLink({ href: '/dashboard', label: 'Dashboard' })}
          {navLink({ href: '/discover', label: 'Discover' })}
          {navLink({ href: '/messages', label: 'Messages', badge: unread.total })}
          {navLink({ href: '/spotlight', label: 'Spotlight' })}

          {/* Everything else lives in tappable groups so the menu stays short.
              The group holding the page you are on opens by itself. */}
          {renderGroup('create', 'Create & Share', ['/moments', '/book-club', '/wave', '/currents', '/weekly'], (
            <>
              {(MOMENTS_LIVE || isAdmin) && (
                navLink({ href: '/moments', label: 'MI Moments', accent: 'var(--brand-personal)' })
              )}
              {(BOOK_CLUB_LIVE || isAdmin) && (
                navLink({ href: '/book-club', label: 'The Book Club', accent: 'var(--brand-personal)' })
              )}
              {navLink({ href: '/wave', label: 'The Wave Feed', accent: '#38bdf8' })}
              {navLink({ href: '/currents', label: 'The Current', accent: '#1e3a8a' })}
              {navLink({ href: '/weekly', label: 'Weekly' })}
            </>
          ))}
          {renderGroup('opps', 'Opportunities', ['/brand-deals', '/collab', '/businesses', '/business'], (
            <>
              {navLink({ href: '/brand-deals', label: 'Brand Deals', accent: 'var(--brand-business)' })}
              {navLink({ href: '/collab', label: 'Collab Board', accent: 'var(--brand-personal)' })}
              {navLink({ href: '/businesses', label: 'Small Businesses', accent: 'var(--brand-business)' })}
            </>
          ))}
          {renderGroup('community', 'Community', ['/meetups', '/projects', '/lobby'], (
            <>
              {/* Seven Oaks (the 3D social club): admins only until LOBBY_LIVE is turned on. */}
              {(LOBBY_LIVE || isAdmin || isOaksGuest) && (
                navLink({ href: '/lobby', label: 'Seven Oaks', accent: '#d8b26a' })
              )}
              {navLink({ href: '/meetups', label: 'Local Meetups', accent: 'var(--brand-market)' })}
              {navLink({ href: '/projects', label: 'Project Rooms', accent: 'var(--brand-personal)' })}
            </>
          ))}
          {renderGroup('learn', 'Learn & Shop', ['/black-sheep-university', '/home-goods'], (
            <>
              {navLink({ href: '/black-sheep-university', label: 'Black Sheep University', accent: 'var(--brand-personal-deep)' })}
              {navLink({ href: '/home-goods', label: 'Mi Home Goods', accent: 'var(--brand-market)' })}
            </>
          ))}
          {renderGroup('me', 'My Profile', ['/edit-profile', '/top-friends', '/info', '/mi-referrals'], (
            <>
              {navLink({ href: '/edit-profile', label: 'Edit Profile' })}
              {navLink({ href: '/top-friends', label: 'Top Friends' })}
              {navLink({ href: '/info', label: 'Information Center' })}
              {/* Mi Referrals shows only for referral roles. */}
              {canSeeReferrals && (
                navLink({ href: '/mi-referrals', label: 'Mi Referrals', accent: 'var(--brand-personal)' })
              )}
            </>
          ))}
          {/* Admin tools: only rendered for staff (is_admin on their profile). */}
          {isAdmin && renderGroup('admin', 'Admin', ['/admin'], (
            <>
              {navLink({ href: '/admin', label: 'Admin', accent: 'var(--brand-personal)' })}
          {isAdmin && (
            <button
              type="button"
              onClick={() => handleOfficial(true)}
              disabled={switching}
              style={{
                display: 'flex', alignItems: 'center', padding: '13px 20px', color: pillText, fontSize: 15, fontWeight: 700,
                borderRadius: 100, background: pillBg, border: `1px solid ${pillBorder}`, letterSpacing: '0.1px',
                cursor: switching ? 'default' : 'pointer', fontFamily: 'inherit', textAlign: 'left',
              }}
            >
              {switching ? 'Opening...' : 'Official Mitype profile'}
            </button>
          )}
            </>
          ))}
          {actingOfficial && (
            <button
              type="button"
              onClick={() => handleOfficial(false)}
              disabled={switching}
              style={{
                display: 'flex', alignItems: 'center', padding: '13px 20px', color: pillText, fontSize: 15, fontWeight: 700,
                borderRadius: 100, background: pillBg, border: `1px solid ${pillBorder}`, letterSpacing: '0.1px',
                cursor: switching ? 'default' : 'pointer', fontFamily: 'inherit', textAlign: 'left',
              }}
            >
              {switching ? 'Switching...' : 'Switch back to my account'}
            </button>
          )}
          {userId && renderGroup('settings', 'Settings', [], (
            <>
              <PushNotificationsToggle userId={userId} pillBg={pillBg} pillBorder={pillBorder} pillText={pillText} />
              <ThemeToggle pillBg={pillBg} pillBorder={pillBorder} pillText={pillText} />
              <FeedbackToggle pillBg={pillBg} pillBorder={pillBorder} pillText={pillText} />
            </>
          ))}
          {!userId && (
            <ThemeToggle pillBg={pillBg} pillBorder={pillBorder} pillText={pillText} />
          )}
          {!hideSignOut && userId && (
            <button
              type="button"
              onClick={handleSignOut}
              style={{
                marginTop: 6,
                padding: '13px 20px',
                background: 'transparent',
                border: `1px solid ${borderColor}`,
                borderRadius: 100,
                color: 'var(--brand-personal-text-mid)',
                fontSize: 15,
                fontWeight: 700,
                cursor: 'pointer',
                fontFamily: 'inherit',
                letterSpacing: '0.1px',
                textAlign: 'left',
              }}
            >
              Sign Out
            </button>
          )}
        </div>
      )}
    </nav>
  );
}
