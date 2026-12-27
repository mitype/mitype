// GET /api/wave/feed?cursor=<iso>&category=<exact-tag>
//
// Returns the next page of videos for the viewer. Filters out:
//  - expired videos (server-enforced via the RLS policy, double-check here)
//  - videos from users the viewer has blocked
//  - videos the viewer has dismissed
//  - videos flagged as removed (moderation)
//
// Optional `category` query param scopes the feed to videos tagged with
// that exact category string (used by the Discover-page category filter).
//
// Sorts by a blended order: compatibility-weighted recency. Recent
// videos from highly compatible creators surface first.

import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '../../../lib/supabaseAdmin';
import { getAuthedUser } from '../../../lib/waveAuth';
import { readWaveWindow } from '../../../lib/waveWindow';
import { calculateCompatibility, getSharedCategories } from '../../../lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BUCKET = 'wave-videos';

export async function GET(req: NextRequest) {
  try {
    const { user, error: authErr } = await getAuthedUser(req);
    if (!user) {
      return NextResponse.json({ error: authErr ?? 'Unauthenticated' }, { status: 401 });
    }

    const url = new URL(req.url);
    const cursor = url.searchParams.get('cursor');
    const category = url.searchParams.get('category');
    // Optional single-creator filter — when present, only return videos
    // from this user. Used by the "fresh wave" story-ring tap target so
    // tapping a ringed avatar opens that creator's videos.
    const creatorUserId = url.searchParams.get('user');

    const supabaseAdmin = getSupabaseAdmin();

    // Get the viewer's categories so we can compute compatibility.
    const { data: myProfile } = await supabaseAdmin
      .from('profiles')
      .select('categories')
      .eq('user_id', user.id)
      .maybeSingle();

    const myCategories: string[] = myProfile?.categories ?? [];

    // Load the viewer's dismissals and blocks once.
    // Blocks come from two places: the Wave menu and the Block button on a
    // profile. A profile block hides both members from each other.
    const [{ data: dismissals }, { data: blocks }, { data: likes }, { data: iBlocked }, { data: blockedMe }] = await Promise.all([
      supabaseAdmin
        .from('wave_dismissals')
        .select('video_id')
        .eq('user_id', user.id),
      supabaseAdmin
        .from('wave_blocks')
        .select('blocked_user_id')
        .eq('blocker_user_id', user.id),
      supabaseAdmin
        .from('wave_likes')
        .select('video_id')
        .eq('user_id', user.id),
      supabaseAdmin
        .from('blocked_users')
        .select('blocked_user_id')
        .eq('user_id', user.id),
      supabaseAdmin
        .from('blocked_users')
        .select('user_id')
        .eq('blocked_user_id', user.id),
    ]);

    const dismissedIds = new Set((dismissals ?? []).map((d: any) => d.video_id));
    const blockedUserIds = new Set<string>([
      ...(blocks ?? []).map((b: any) => b.blocked_user_id),
      ...(iBlocked ?? []).map((b: any) => b.blocked_user_id),
      ...(blockedMe ?? []).map((b: any) => b.user_id),
    ]);
    const likedIds = new Set((likes ?? []).map((l: any) => l.video_id));

    // Read the next batch, newest first, and leave out dismissed videos and
    // blocked members. We DO include the viewer's own videos: it's good
    // feedback to see your post sitting in the same feed, and helps when the
    // feed is still small.
    const nowIso = new Date().toISOString();
    let feedErr: unknown = null;
    const { rows: filtered, nextCursor } = await readWaveWindow<any>(
      async (before, limit) => {
        let query = supabaseAdmin
          .from('wave_videos')
          .select('id, user_id, storage_path, caption, category, duration_seconds, width, height, created_at, expires_at, like_count, view_count, linked_listing_id, linked_business_id, watermark_baked')
          .eq('is_removed', false)
          .gt('expires_at', nowIso)
          .order('created_at', { ascending: false })
          .limit(limit);
        if (before) query = query.lt('created_at', before);
        if (category) query = query.eq('category', category);
        if (creatorUserId) query = query.eq('user_id', creatorUserId);
        const { data, error } = await query;
        if (error) feedErr = error;
        return data ?? [];
      },
      (v) => !dismissedIds.has(v.id) && !blockedUserIds.has(v.user_id),
      cursor,
    );
    if (feedErr) {
      console.error('[wave/feed] candidate fetch error:', feedErr);
      return NextResponse.json({ error: 'Could not load feed' }, { status: 500 });
    }

    // Load creator profiles for the filtered candidates.
    const creatorIds = Array.from(new Set(filtered.map((v: any) => v.user_id)));
    const { data: creatorProfiles } = await supabaseAdmin
      .from('profiles')
      .select('user_id, username, avatar_url, categories, bio')
      .in('user_id', creatorIds);

    const profileMap = new Map<string, any>(
      (creatorProfiles ?? []).map((p: any) => [p.user_id, p])
    );

    // Score each video with compatibility-weighted recency, then sort.
    const now = Date.now();
    const scored = filtered.map((v: any) => {
      const creator = profileMap.get(v.user_id);
      const theirCategories: string[] = creator?.categories ?? [];
      const compatibility = calculateCompatibility(myCategories, theirCategories);
      const shared = getSharedCategories(myCategories, theirCategories);
      const ageHours = Math.max(0, (now - new Date(v.created_at).getTime()) / (1000 * 60 * 60));
      // Compatibility worth up to ~100 pts; recency adds up to ~60 pts (fresher = higher).
      const recencyBoost = Math.max(0, 60 - ageHours * 2);
      const rankScore = compatibility + recencyBoost;
      return {
        ...v,
        creator: creator
          ? {
              username: creator.username,
              avatarUrl: creator.avatar_url,
              bio: creator.bio,
            }
          : null,
        compatibility,
        sharedCategories: shared,
        likedByMe: likedIds.has(v.id),
        rankScore,
      };
    });

    scored.sort((a: any, b: any) => b.rankScore - a.rankScore);

    const page = scored;

    // Hydrate linked Mi Home Goods listings + business profiles for the
    // page (bulk lookup, one query each). We render a small chip on the
    // Wave feed that deep-links to the entity.
    const listingIds = Array.from(
      new Set(page.map((v: any) => v.linked_listing_id).filter(Boolean))
    );
    const businessIds = Array.from(
      new Set(page.map((v: any) => v.linked_business_id).filter(Boolean))
    );
    const [{ data: listings }, { data: businesses }] = await Promise.all([
      listingIds.length > 0
        ? supabaseAdmin
            .from('home_goods_listings')
            .select('id, title, price_cents, price_kind, status, photo_urls')
            .in('id', listingIds)
        : Promise.resolve({ data: [] as any[] }),
      businessIds.length > 0
        ? supabaseAdmin
            .from('business_profiles')
            .select('id, user_id, business_name, logo_url, is_published')
            .in('id', businessIds)
        : Promise.resolve({ data: [] as any[] }),
    ]);
    const listingMap = new Map<string, any>((listings ?? []).map((l: any) => [l.id, l]));
    const businessMap = new Map<string, any>((businesses ?? []).map((b: any) => [b.id, b]));
    // Map business owner → username so the chip can deep-link to
    // /business/<username>.
    const ownerUserIds = Array.from(
      new Set((businesses ?? []).map((b: any) => b.user_id))
    );
    const { data: ownerRows } = ownerUserIds.length > 0
      ? await supabaseAdmin.from('profiles').select('user_id, username').in('user_id', ownerUserIds)
      : { data: [] as any[] };
    const ownerUsername = new Map<string, string>(
      (ownerRows ?? []).map((r: any) => [r.user_id, r.username])
    );

    // Generate public URLs for the videos. The bucket is public so this is direct.
    const items = page.map((v: any) => {
      const { data: pub } = supabaseAdmin.storage.from(BUCKET).getPublicUrl(v.storage_path);
      const linkedListing = v.linked_listing_id ? listingMap.get(v.linked_listing_id) : null;
      const linkedBiz = v.linked_business_id ? businessMap.get(v.linked_business_id) : null;
      return {
        id: v.id,
        videoUrl: pub.publicUrl,
        caption: v.caption,
        watermarkBaked: v.watermark_baked !== false,
        category: v.category,
        durationSeconds: v.duration_seconds,
        createdAt: v.created_at,
        expiresAt: v.expires_at,
        likeCount: v.like_count,
        viewCount: v.view_count,
        compatibility: v.compatibility,
        sharedCategories: v.sharedCategories,
        likedByMe: v.likedByMe,
        creator: v.creator
          ? { ...v.creator, userId: v.user_id }
          : null,
        // Bridge chips. Null when no link, hidden by the player.
        linkedListing:
          linkedListing && linkedListing.status === 'active'
            ? {
                id: linkedListing.id,
                title: linkedListing.title,
                priceCents: linkedListing.price_cents,
                priceKind: linkedListing.price_kind,
                photoUrl: Array.isArray(linkedListing.photo_urls) ? linkedListing.photo_urls[0] : null,
              }
            : null,
        linkedBusiness:
          linkedBiz && linkedBiz.is_published
            ? {
                id: linkedBiz.id,
                name: linkedBiz.business_name,
                logoUrl: linkedBiz.logo_url,
                ownerUsername: ownerUsername.get(linkedBiz.user_id) ?? null,
              }
            : null,
      };
    });

    return NextResponse.json({ items, nextCursor });
  } catch (err: any) {
    console.error('[wave/feed] handler error:', err);
    return NextResponse.json({ error: err.message ?? 'Internal error' }, { status: 500 });
  }
}
