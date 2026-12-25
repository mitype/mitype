'use client';
// /lobby: the virtual hangout lobby (under construction).
//
// A 3D cafe where members walk around as avatars with their username above
// their head. Phase 1: empty room, capsule avatars, joystick and tap to
// walk, everyone in the room sees each other move.
//
// Access: active or trialing members only, and while LOBBY_LIVE is false,
// admins only. The 3D code is loaded lazily, after the check passes, so
// nobody else ever downloads it.

import './lobby.css';
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { supabase } from '../lib/supabaseClient';
import { hasActiveAccess } from '../lib/access';
import { LOBBY_LIVE } from '../lib/momentsFlags';
import { cleanLook, type Look } from './avatarLook';
import { Drawable } from './Drawable';

const LobbyScene = dynamic(() => import('./LobbyScene'), {
  ssr: false,
  loading: () => (
    <div className="lb-center lb-center-logo">
      <img src="/seven-oaks/seal-neon.svg" alt="Seven Oaks Social Club" width={220} height={220} />
      <span>Setting up the room</span>
    </div>
  ),
});

interface Me { id: string; username: string; blocked: ReadonlySet<string>; look: Look | null }

// Local testing only: /lobby?seat=2 in a second tab joins as a second person,
// so movement sync can be checked with one account. Ignored in production.
function testSeatKey(userId: string): string {
  if (process.env.NODE_ENV === 'production') return userId;
  const seat = new URLSearchParams(window.location.search).get('seat');
  return seat && /^[0-9]{1,2}$/.test(seat) ? `${userId}~${seat}` : userId;
}

export default function LobbyPage() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (cancelled) return;
        if (!user) { router.replace('/login'); return; }

        const [{ data: sub }, { data: profile }, { data: guest }] = await Promise.all([
          supabase.from('subscriptions').select('status').eq('user_id', user.id).maybeSingle(),
          supabase.from('profiles').select('is_admin, username').eq('user_id', user.id).maybeSingle(),
          // On the Seven Oaks guest list? (false if the table is not set up yet)
          supabase.rpc('seven_oaks_is_guest'),
        ]);
        if (cancelled) return;
        if (!hasActiveAccess(sub?.status)) { router.replace('/subscription'); return; }
        if (!LOBBY_LIVE && !profile?.is_admin && guest !== true) { router.replace('/dashboard'); return; }

        // People this member has blocked never appear in their lobby.
        // The table may not exist in every environment, so a failure here
        // just means an empty list.
        const blocked = new Set<string>();
        const { data: rows } = await supabase
          .from('blocked_users')
          .select('blocked_user_id')
          .eq('user_id', user.id);
        for (const r of (rows ?? []) as Array<{ blocked_user_id: string }>) blocked.add(r.blocked_user_id);
        if (cancelled) return;

        // The look they chose before (saved on their account), if any.
        const look = cleanLook((user.user_metadata as Record<string, unknown> | undefined)?.lobby_look);

        setMe({ id: testSeatKey(user.id), username: profile?.username ?? '', blocked, look });
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => { cancelled = true; };
  }, [router]);

  return (
    <div className="lb-root" data-no-swipe-back="true">
      <header className="lb-header">
        <button type="button" className="lb-close" onClick={() => router.push('/dashboard')} aria-label="Leave Seven Oaks">
          <span aria-hidden="true">×</span>
        </button>
        <img className="lb-mark" src="/seven-oaks/mark.svg" alt="" width={30} height={30} />
        <h1 className="lb-title">Seven Oaks</h1>
        {!LOBBY_LIVE && <span className="lb-badge">Owner preview</span>}
      </header>

      {failed && <div className="lb-center">Something went wrong. Please reload the page.</div>}
      {!failed && !me && <div className="lb-center">Checking your access</div>}
      {me && <Drawable><LobbyScene userId={me.id} username={me.username} blocked={me.blocked} savedLook={me.look} /></Drawable>}
    </div>
  );
}
