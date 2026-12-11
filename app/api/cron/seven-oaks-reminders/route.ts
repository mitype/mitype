// GET /api/cron/seven-oaks-reminders
//
// Sends the "Friday Night at Seven Oaks starts soon" reminder to members who
// asked for it, about 15 minutes before the start. Vercel runs this every
// 15 minutes on Friday evenings (see vercel.json); it only sends inside the
// reminder window, and the database sends each member one reminder per night.
//
// Protected by the CRON_SECRET header so randoms can't trigger it.

import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '../../../lib/supabaseAdmin';
import { reminderWindow } from '../../../lobby/clubEvents';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get('authorization');
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!reminderWindow(Date.now())) return NextResponse.json({ sent: 0, window: false });
  try {
    const { data, error } = await getSupabaseAdmin().rpc('seven_oaks_send_reminders');
    if (error) {
      console.error('[seven-oaks-reminders]', error.message);
      return NextResponse.json({ error: 'Reminders failed' }, { status: 500 });
    }
    return NextResponse.json({ sent: data ?? 0, window: true });
  } catch (e) {
    console.error('[seven-oaks-reminders]', e);
    return NextResponse.json({ error: 'Reminders failed' }, { status: 500 });
  }
}
