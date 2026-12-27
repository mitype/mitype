// POST /api/wave/view — record that the viewer watched this video
// Fire-and-forget from the client. We also nudge view_count.

import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '../../../lib/supabaseAdmin';
import { getAuthedUser } from '../../../lib/waveAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const { user } = await getAuthedUser(req);
    if (!user) {
      // Silent fail — views aren't worth blocking on auth errors.
      return NextResponse.json({ success: false });
    }

    const { videoId } = await req.json();
    if (!videoId) {
      return NextResponse.json({ success: false });
    }

    const supabaseAdmin = getSupabaseAdmin();

    // Insert view record. Conflict means we already counted this viewer.
    // Only a row that was really added comes back, so watching again (or
    // reloading the page) no longer adds to the number.
    const { data: added, error: viewErr } = await supabaseAdmin
      .from('wave_views')
      .upsert(
        { video_id: videoId, user_id: user.id },
        { onConflict: 'video_id,user_id', ignoreDuplicates: true }
      )
      .select('video_id');

    if (!viewErr && added && added.length > 0) {
      const { error: rpcErr } = await supabaseAdmin.rpc('increment_wave_view', { vid: videoId });
      if (rpcErr) {
        // The counter function is missing: count the viewers instead.
        const { count } = await supabaseAdmin
          .from('wave_views')
          .select('video_id', { count: 'exact', head: true })
          .eq('video_id', videoId);
        if (count !== null) {
          await supabaseAdmin.from('wave_videos').update({ view_count: count }).eq('id', videoId);
        }
      }
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false });
  }
}
