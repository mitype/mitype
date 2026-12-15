// GET /api/lobby/ice
//
// Connection helpers (ICE servers) for voice in the lobby. Voice goes
// straight between members' devices (WebRTC), so it costs nothing to run.
// STUN (helps devices find each other) is free. A few networks (some
// offices, some mobile carriers) also need a TURN relay; if Cloudflare TURN
// keys are set, this route hands out short lived relay credentials too
// (Cloudflare's first 1,000 GB a month are included free).
//
// Env (optional): CLOUDFLARE_TURN_KEY_ID, CLOUDFLARE_TURN_KEY_API_TOKEN
// Only signed in members get credentials, and while the lobby is not live
// (LOBBY_LIVE false) only admins.

import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '../../../lib/supabaseAdmin';
import { LOBBY_LIVE } from '../../../lib/momentsFlags';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const FREE_STUN = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'] }];

export async function GET(req: NextRequest) {
  const auth = req.headers.get('authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  const admin = getSupabaseAdmin();
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  if (!LOBBY_LIVE) {
    const { data: profile } = await admin.from('profiles').select('is_admin').eq('user_id', data.user.id).maybeSingle();
    let guest = false;
    if (!profile?.is_admin) {
      const { data: g } = await admin.from('seven_oaks_guests').select('user_id').eq('user_id', data.user.id).maybeSingle();
      guest = !!g;
    }
    if (!profile?.is_admin && !guest) return NextResponse.json({ error: 'Not available yet' }, { status: 403 });
  }

  const keyId = process.env.CLOUDFLARE_TURN_KEY_ID;
  const apiToken = process.env.CLOUDFLARE_TURN_KEY_API_TOKEN;
  if (!keyId || !apiToken) {
    return NextResponse.json({ iceServers: FREE_STUN, relay: false }, { headers: { 'Cache-Control': 'no-store' } });
  }
  try {
    const res = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: 6 * 3600 }),
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`TURN ${res.status}`);
    const json = (await res.json()) as { iceServers?: unknown };
    if (!Array.isArray(json.iceServers)) throw new Error('No ice servers');
    return NextResponse.json({ iceServers: json.iceServers, relay: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    // Voice still works for most people without the relay.
    return NextResponse.json({ iceServers: FREE_STUN, relay: false }, { headers: { 'Cache-Control': 'no-store' } });
  }
}
