'use client';
// /wave — The Wave feed.
//
// Vertical full-bleed scroll of creator videos. Snap-scrolling so each
// video locks to viewport on swipe. Currently-visible video autoplays.
// First-time users see the tutorial overlay.
//
// Mobile-first; on desktop the player is centered with phone-shaped
// constraints for a TikTok-like experience.

import { hasActiveAccess } from '../lib/access';
import { useEffect, useRef, useState, useCallback } from 'react';
import { FeatureInfoButton } from '../components/FeatureInfoButton';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '../lib/supabaseClient';
import { WaveTutorial } from '../components/WaveTutorial';
import { FeatureTutorial } from '../components/FeatureTutorial';
import { SignalGateIntro } from '../components/SignalGateIntro';
import { toast } from '../lib/toast';
import { markSeen } from '../lib/lastSeen';
import { feedback } from '../lib/feedback';

interface WaveItem {
  id: string;
  videoUrl: string;
  caption: string | null;
  /** True when the Mitype watermark is already part of the video file. */
  watermarkBaked?: boolean;
  category: string | null;
  durationSeconds: number | null;
  createdAt: string;
  expiresAt: string;
  likeCount: number;
  viewCount: number;
  compatibility: number;
  sharedCategories: string[];
  likedByMe: boolean;
  creator: {
    userId: string;
    username: string;
    avatarUrl: string | null;
    bio: string | null;
  } | null;
  /** Bridge chips: only one is non-null at a time. Set when the creator
   *  attached a Mi Home Goods listing or a business profile at upload time. */
  linkedListing?: {
    id: string;
    title: string;
    priceCents: number | null;
    priceKind: string | null;
    photoUrl: string | null;
  } | null;
  linkedBusiness?: {
    id: string;
    name: string;
    logoUrl: string | null;
    ownerUsername: string | null;
  } | null;
}

// Heart animation rendered when a user double-taps to like.
interface FloatingHeart {
  id: number;
  x: number;
  y: number;
}

// Item awaiting a possible undo after Skip. We stash the full record so
// we can re-insert it at its original slot if the user changes their mind.
interface UndoSkipState {
  item: WaveItem;
  index: number;
  expiresAt: number; // wall-clock ms when the toast auto-dismisses
}

// How far apart two taps can be (ms) to count as a double-tap.
const DOUBLE_TAP_WINDOW_MS = 300;
// How long the Undo Skip toast stays on screen.
const UNDO_SKIP_WINDOW_MS = 5000;
// Section-distance from the active video beyond which we release the
// `src` to avoid accumulating decoded video buffers in memory.
const WINDOW_RADIUS = 2;
// Treat a video as "expiring soon" when this much (or less) time remains.
const EXPIRING_SOON_MS = 24 * 60 * 60 * 1000;

export default function WavePage() {
  const router = useRouter();
  // Optional category scope read from the URL — if present, the feed is
  // narrowed to videos tagged with this category. Used when entering
  // The Wave from the Discover category filter
  // (e.g. `/wave?category=🍕 Food Blogger`). Read from window.location
  // instead of useSearchParams to avoid the Next 16 Suspense requirement.
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [creatorFilter, setCreatorFilter] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRefs = useRef<Map<string, HTMLVideoElement>>(new Map());
  // How many times a video has been retried after a load error, so a brief
  // storage hiccup (for example a 503) heals itself instead of showing the
  // "could not be played" message straight away.
  const videoRetryCounts = useRef<Map<string, number>>(new Map());
  const [user, setUser] = useState<any>(null);
  const [items, setItems] = useState<WaveItem[]>([]);
  // Ids of videos the browser could not load or decode. Shows a friendly
  // message instead of a silent black screen.
  const [failedVideoIds, setFailedVideoIds] = useState<Set<string>>(new Set());
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(true);
  // Audio handling. We want videos to play with sound by default, but
  // every mobile browser (especially iOS Safari) requires muted autoplay
  // until the user has interacted with the page. We start with sound
  // enabled IF this device has already tapped-to-enable in a previous
  // session (cached in localStorage); otherwise we'll briefly fall back
  // to muted, show a one-tap "🔊 Enable sound" nudge, and flip the flag
  // forever once they tap.
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [showTutorial, setShowTutorial] = useState(false);
  const [menuVideoId, setMenuVideoId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  // Which video the user has manually paused via tap. Cleared whenever
  // the visible video changes so scrolling back to a previously-paused
  // video still auto-plays a fresh viewing.
  const [pausedId, setPausedId] = useState<string | null>(null);
  // "now" snapshot for expiration display — updated every 60s via a
  // background timer instead of reading Date.now() during render (which
  // React 19 treats as impure and refuses to run).
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  // Swipe-to-exit tracking. We capture the start point of a touch on
  // each video section and, on touchend, compare to the end point. A
  // right-to-left swipe with low vertical drift dismisses the Wave and
  // sends the user back to the previous page (router.back()).
  const swipeStartRef = useRef<{ x: number; y: number; t: number } | null>(null);
  // Index of the currently-visible video in `items`. Drives the memory
  // windowing logic that releases `src` for distant videos.
  const [activeIndex, setActiveIndex] = useState(0);
  // How each video fills the screen ('cover' = edge to edge for portrait,
  // 'contain' = whole frame for wide/square). Set once the video's size is known.
  const [fitById, setFitById] = useState<Record<string, 'cover' | 'contain'>>({});
  // Latest sound setting, readable from the player callbacks.
  const soundRef = useRef(false);
  // Floating hearts spawned by double-tap-to-like; auto-cleared after
  // their CSS animation finishes.
  const [floatingHearts, setFloatingHearts] = useState<FloatingHeart[]>([]);
  const heartIdRef = useRef(0);
  // Per-video last-tap timestamp + position; used to distinguish a
  // double-tap (like) from a single tap (pause/resume).
  const lastTapRef = useRef<{ videoId: string; t: number } | null>(null);
  const singleTapTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Which video, if any, currently has the "Why this video?" panel open.
  const [whyVideoId, setWhyVideoId] = useState<string | null>(null);
  // Pending Skip + timeout for the Undo Skip toast.
  const [undoSkip, setUndoSkip] = useState<UndoSkipState | null>(null);
  const undoSkipTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Set of video IDs whose `view` has already been recorded this session.
  // Avoids inflating view counts when the user scrolls past the same
  // video multiple times.
  const seenViewsRef = useRef<Set<string>>(new Set());
  // Network-aware feed-fetch in-flight guard, used by retry logic.
  const feedFetchInFlightRef = useRef(false);

  // Fetch helper that includes the current session's access token.
  const apiFetch = useCallback(async (path: string, init?: RequestInit) => {
    const { data: sess } = await supabase.auth.getSession();
    const token = sess.session?.access_token;
    return fetch(path, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers ?? {}),
      },
    });
  }, []);

  // Stamp "last time this device opened the Wave Feed" so the
  // dashboard card stops pulsating for this user until new content
  // arrives after now.
  useEffect(() => {
    markSeen('wave');
  }, []);

  // Initial load: check auth, check tutorial flag, load first page of feed.
  useEffect(() => {
    (async () => {
      // Read the optional `?category=` URL filter before we kick off
      // the first feed load so the filter is applied from the start.
      const search = typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search)
        : null;
      const cat = search?.get('category') ?? null;
      const creator = search?.get('user') ?? null;
      setCategoryFilter(cat);
      setCreatorFilter(creator);

      // If the user has ever tapped to enable sound on this device,
      // start with sound on so the very first video plays with audio.
      if (typeof window !== 'undefined' && window.localStorage.getItem('mitype-wave-sound') === '1') {
        setSoundEnabled(true);
      }

      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.push('/login');
        return;
      }

      // Subscription gate — Wave is a subscriber-only feature. Free
      // users get bounced to /subscription. Same pattern as Discover
      // and Spotlight.
      const { data: sub } = await supabase
        .from('subscriptions')
        .select('status')
        .eq('user_id', user.id)
        .maybeSingle();
      const isSubscribed = hasActiveAccess(sub?.status);
      if (!isSubscribed) {
        router.push('/subscription');
        return;
      }

      setUser(user);

      const { data: profile } = await supabase
        .from('profiles')
        .select('wave_tutorial_seen')
        .eq('user_id', user.id)
        .maybeSingle();
      if (!profile?.wave_tutorial_seen) {
        setShowTutorial(true);
      }

      await loadFeedWithFilter(null, cat, creator);
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadFeed(cur: string | null) {
    return loadFeedWithFilter(cur, categoryFilter, creatorFilter);
  }

  // Internal: lets the initial mount call this synchronously with the
  // category value it just read from the URL, without waiting for the
  // state update to flush. Includes a single 750ms retry on transient
  // errors so brief mobile-network blips don't surface as a hard fail.
  async function loadFeedWithFilter(
    cur: string | null,
    cat: string | null,
    creator: string | null
  ) {
    if (feedFetchInFlightRef.current) return;
    feedFetchInFlightRef.current = true;
    const qs = new URLSearchParams();
    if (cur) qs.set('cursor', cur);
    if (cat) qs.set('category', cat);
    if (creator) qs.set('user', creator);
    const queryString = qs.toString();
    const url = `/api/wave/feed${queryString ? `?${queryString}` : ''}`;

    async function attempt(): Promise<{ ok: boolean; json: any } | null> {
      try {
        const res = await apiFetch(url);
        const json = await res.json().catch(() => ({} as any));
        return { ok: res.ok, json };
      } catch {
        return null;
      }
    }

    try {
      let outcome = await attempt();
      // Retry once on network failure OR transient 5xx — but never on
      // 401/403/404 where retrying is pointless.
      if (
        outcome === null ||
        (!outcome.ok && (outcome.json?.status ?? 0) >= 500) ||
        outcome === null
      ) {
        await new Promise((r) => setTimeout(r, 750));
        const retried = await attempt();
        if (retried) outcome = retried;
      }
      if (!outcome) {
        toast.error('Network hiccup loading the wave. Try again in a moment.');
        return;
      }
      const { ok, json } = outcome;
      if (!ok) {
        toast.error(json.error ?? 'Could not load feed');
        return;
      }
      setItems((prev) => (cur ? [...prev, ...(json.items ?? [])] : (json.items ?? [])));
      setCursor(json.nextCursor ?? null);
      setHasMore(Boolean(json.nextCursor));
    } finally {
      feedFetchInFlightRef.current = false;
    }
  }

  async function handleTutorialDone() {
    setShowTutorial(false);
    if (user) {
      await supabase
        .from('profiles')
        .update({ wave_tutorial_seen: true })
        .eq('user_id', user.id);
    }
  }

  // IntersectionObserver-driven autoplay: the currently-visible video plays,
  // every other video pauses and rewinds. We try to play with sound on,
  // and fall back to muted-autoplay + a "tap to enable sound" prompt only
  // if the browser blocks audio autoplay (iOS Safari, etc.).
  useEffect(() => {
    if (!containerRef.current || items.length === 0) return;

    async function playWithSoundFallback(el: HTMLVideoElement) {
      el.muted = !soundRef.current;
      try {
        await el.play();
      } catch {
        // Audio autoplay blocked — fall back to muted autoplay. The
        // persistent sound toggle at the bottom-left of the screen lets
        // the user opt-in to sound with one tap.
        try {
          el.muted = true;
          await el.play();
        } catch {
          // Some other reason; ignore.
        }
      }
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = entry.target.getAttribute('data-video-id');
          const el = videoRefs.current.get(id ?? '');
          if (!el || !id) continue;
          if (entry.isIntersecting && entry.intersectionRatio > 0.65) {
            setActiveId(id);
            // Keep activeIndex in sync so the windowing logic knows
            // which sections are within WINDOW_RADIUS.
            const idx = items.findIndex((it) => it.id === id);
            if (idx >= 0) setActiveIndex(idx);
            // Clear any manual-pause state — scrolling onto a video
            // always starts a fresh autoplay.
            setPausedId((prev) => (prev === id ? null : prev));
            playWithSoundFallback(el);
            // Per-session view dedup: only count one view per video per
            // session, regardless of how many times the user scrolls
            // past it. Honest counts beat inflated ones.
            if (!seenViewsRef.current.has(id)) {
              seenViewsRef.current.add(id);
              apiFetch('/api/wave/view', {
                method: 'POST',
                body: JSON.stringify({ videoId: id }),
              }).catch(() => {});
            }
          } else {
            el.pause();
            el.currentTime = 0;
          }
        }
      },
      { root: containerRef.current, threshold: [0.65] }
    );
    const nodes = containerRef.current.querySelectorAll('[data-video-id]');
    nodes.forEach((n) => observer.observe(n));

    // Infinite scroll: load more when nearing the bottom.
    const sentinel = containerRef.current.querySelector('[data-sentinel]');
    let loadObserver: IntersectionObserver | null = null;
    if (sentinel && hasMore && cursor) {
      loadObserver = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          loadFeed(cursor);
        }
      }, { root: containerRef.current });
      loadObserver.observe(sentinel);
    }

    return () => {
      observer.disconnect();
      loadObserver?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, soundEnabled, cursor, hasMore]);

  // Keep every video's real mute state in step with the sound setting.
  // React's `muted` prop does not update the DOM property after the first
  // render, so a device that remembered "sound on" could show the speaker
  // icon while the video stayed silent until the toggle was tapped twice.
  useEffect(() => {
    soundRef.current = soundEnabled;
    videoRefs.current.forEach((el) => { el.muted = !soundEnabled; });
    if (soundEnabled && activeId) {
      const el = videoRefs.current.get(activeId);
      if (el && el.paused && pausedId !== activeId) el.play().catch(() => {});
    }
  }, [soundEnabled, activeId, pausedId]);

  // Browsers only allow sound after a tap. If sound is on but the playing
  // video was started silent, the first touch anywhere unmutes it.
  useEffect(() => {
    function unlock() {
      if (!soundRef.current || !activeId) return;
      const el = videoRefs.current.get(activeId);
      if (el && el.muted) {
        el.muted = false;
        el.play().catch(() => {});
      }
    }
    document.addEventListener('pointerdown', unlock, { passive: true });
    return () => document.removeEventListener('pointerdown', unlock);
  }, [activeId]);

  // Auto-pause the active video when the user backgrounds the app /
  // switches tabs, and resume on return (unless they manually paused).
  // Saves battery + avoids the surprise of audio playing somewhere the
  // user isn't looking.
  useEffect(() => {
    function onVisibilityChange() {
      const el = activeId ? videoRefs.current.get(activeId) : null;
      if (!el) return;
      if (document.visibilityState === 'hidden') {
        el.pause();
      } else if (document.visibilityState === 'visible') {
        if (pausedId !== activeId) {
          el.play().catch(() => {});
        }
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [activeId, pausedId]);

  // Cleanup outstanding timers on unmount.
  useEffect(() => {
    return () => {
      if (singleTapTimeoutRef.current) clearTimeout(singleTapTimeoutRef.current);
      if (undoSkipTimeoutRef.current) clearTimeout(undoSkipTimeoutRef.current);
    };
  }, []);

  // One-tap handler: user grants sound permission for the whole feed.
  // Remember the choice locally so future sessions never need the tap.
  function enableSound() {
    setSoundEnabled(true);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('mitype-wave-sound', '1');
      } catch {
        // localStorage unavailable; non-fatal.
      }
    }
    // Immediately unmute and (re)play the currently active video.
    // The click that triggered this counts as a user gesture, so iOS
    // Safari will allow the unmuted play() that follows.
    if (activeId) {
      const el = videoRefs.current.get(activeId);
      if (el) {
        el.muted = false;
        el.play().catch(() => {});
      }
    }
  }

  // Tap the video. We support BOTH single-tap (pause/resume) and
  // double-tap (like with floating-heart animation). To tell them apart
  // we defer the single-tap action until DOUBLE_TAP_WINDOW_MS has passed
  // with no second tap.
  function handleVideoTap(videoId: string, e: React.MouseEvent<HTMLVideoElement>) {
    const now = Date.now();
    const last = lastTapRef.current;

    // Double-tap detected — fire the like AND show a floating heart at
    // the second tap's coordinates relative to the video element.
    if (last && last.videoId === videoId && now - last.t < DOUBLE_TAP_WINDOW_MS) {
      lastTapRef.current = null;
      if (singleTapTimeoutRef.current) {
        clearTimeout(singleTapTimeoutRef.current);
        singleTapTimeoutRef.current = null;
      }
      const target = e.currentTarget;
      const rect = target.getBoundingClientRect();
      spawnHeart(e.clientX - rect.left, e.clientY - rect.top);
      // Only flip from unliked → liked on double-tap; never accidentally
      // unlike the way Instagram does it.
      const current = items.find((it) => it.id === videoId);
      if (current && !current.likedByMe) {
        handleLike(videoId);
      }
      return;
    }

    // First tap recorded; schedule the single-tap pause/resume to fire
    // only if a second tap doesn't come in.
    lastTapRef.current = { videoId, t: now };
    if (singleTapTimeoutRef.current) {
      clearTimeout(singleTapTimeoutRef.current);
    }
    singleTapTimeoutRef.current = setTimeout(() => {
      singleTapTimeoutRef.current = null;
      lastTapRef.current = null;
      const el = videoRefs.current.get(videoId);
      if (!el) return;
      if (el.paused) {
        el.play().catch(() => {});
        setPausedId((prev) => (prev === videoId ? null : prev));
      } else {
        el.pause();
        setPausedId(videoId);
      }
    }, DOUBLE_TAP_WINDOW_MS);
  }

  // Spawn a floating-heart sprite that the CSS animation in the
  // component tree will scale up + fade out, then schedule its removal.
  function spawnHeart(x: number, y: number) {
    const id = ++heartIdRef.current;
    setFloatingHearts((prev) => [...prev, { id, x, y }]);
    setTimeout(() => {
      setFloatingHearts((prev) => prev.filter((h) => h.id !== id));
    }, 1100);
  }

  // Swipe-to-exit gesture. On touchend, if the user dragged their finger
  // significantly leftward with little vertical drift, dismiss the Wave
  // feed and pop back to where they came from. This complements the
  // back arrow in the top bar with a native-feeling gesture.
  function handleSectionTouchStart(e: React.TouchEvent) {
    const t = e.touches[0];
    if (!t) return;
    swipeStartRef.current = { x: t.clientX, y: t.clientY, t: Date.now() };
  }
  function handleSectionTouchEnd(e: React.TouchEvent) {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const dt = Date.now() - start.t;
    // Treat as a leftward exit swipe when the horizontal distance is
    // large, the vertical drift is small, and the gesture is brisk —
    // these thresholds avoid hijacking the vertical scroll-snap and
    // single-tap-to-pause gestures.
    if (dx < -90 && Math.abs(dy) < 60 && dt < 600) {
      router.back();
    }
  }

  // Toggle the other direction — user wants quiet again.
  function disableSound() {
    setSoundEnabled(false);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem('mitype-wave-sound');
      } catch {
        // Non-fatal.
      }
    }
    if (activeId) {
      const el = videoRefs.current.get(activeId);
      if (el) el.muted = true;
    }
  }

  async function handleLike(videoId: string) {
    const wasLiked = items.find((it) => it.id === videoId)?.likedByMe;
    if (wasLiked) feedback.unlike(); else feedback.like();
    // Optimistic UI: flip immediately.
    setItems((prev) =>
      prev.map((it) =>
        it.id === videoId
          ? {
              ...it,
              likedByMe: !it.likedByMe,
              likeCount: it.likedByMe ? Math.max(0, it.likeCount - 1) : it.likeCount + 1,
            }
          : it
      )
    );
    const res = await apiFetch('/api/wave/like', {
      method: 'POST',
      body: JSON.stringify({ videoId }),
    });
    if (!res.ok) {
      // Roll back on failure.
      setItems((prev) =>
        prev.map((it) =>
          it.id === videoId
            ? {
                ...it,
                likedByMe: !it.likedByMe,
                likeCount: it.likedByMe ? Math.max(0, it.likeCount - 1) : it.likeCount + 1,
              }
            : it
        )
      );
      toast.error('Could not save like');
    }
  }

  async function handleDismiss(videoId: string) {
    // Stash the item so we can offer an Undo for 5 seconds.
    const index = items.findIndex((it) => it.id === videoId);
    const item = index >= 0 ? items[index] : null;

    const res = await apiFetch('/api/wave/dismiss', {
      method: 'POST',
      body: JSON.stringify({ videoId }),
    });
    if (res.ok) {
      setItems((prev) => prev.filter((it) => it.id !== videoId));
      if (item) {
        if (undoSkipTimeoutRef.current) clearTimeout(undoSkipTimeoutRef.current);
        const expiresAt = Date.now() + UNDO_SKIP_WINDOW_MS;
        setUndoSkip({ item, index, expiresAt });
        undoSkipTimeoutRef.current = setTimeout(() => {
          setUndoSkip(null);
          undoSkipTimeoutRef.current = null;
        }, UNDO_SKIP_WINDOW_MS);
      }
    } else {
      toast.error('Could not dismiss');
    }
  }

  // Reverse a Skip within the 5-second undo window. Deletes the
  // server-side dismissal row so the video could reappear in future
  // feeds AND re-inserts it locally at its original slot.
  async function handleUndoSkip() {
    if (!undoSkip) return;
    const { item, index } = undoSkip;
    if (undoSkipTimeoutRef.current) clearTimeout(undoSkipTimeoutRef.current);
    undoSkipTimeoutRef.current = null;
    setUndoSkip(null);
    // Re-insert immediately for optimistic feel.
    setItems((prev) => {
      const next = prev.slice();
      const clampedIndex = Math.min(Math.max(index, 0), next.length);
      next.splice(clampedIndex, 0, item);
      return next;
    });
    const res = await apiFetch('/api/wave/undismiss', {
      method: 'POST',
      body: JSON.stringify({ videoId: item.id }),
    });
    if (!res.ok) {
      // Server-side undo failed — leave the local re-insert in place
      // because the user clearly wants this video back, but warn so they
      // know the dismissal might come back on next refresh.
      toast.error('Could not fully undo. Refresh to recheck.');
    }
  }

  // Chat with the creator of the current video. We open (or create) a
  // 1:1 conversation row, then route the user straight into that
  // thread inside the existing /messages center. This is the deep-link
  // path the messages page already supports via `?user=<creatorUserId>`.
  async function handleChat(creatorUserId: string) {
    if (!user) {
      router.push('/login');
      return;
    }
    if (creatorUserId === user.id) return; // shouldn't happen — UI gates this

    try {
      // Look up any existing conversation that contains both participants.
      const { data: existing } = await supabase
        .from('conversations')
        .select('id')
        .contains('participant_ids', [user.id, creatorUserId])
        .maybeSingle();

      if (!existing) {
        // None yet — create a pending conversation, same flow as a
        // right-swipe on Discover. The recipient will see it as a
        // connection request to approve.
        await supabase.from('conversations').insert({
          participant_ids: [user.id, creatorUserId],
          initiated_by: user.id,
          status: 'pending',
        });
      }
    } catch (e) {
      // Non-fatal — even if conversation creation fails, deep-linking
      // the user to /messages still gets them to a useful place.
      console.warn('[wave/chat] could not ensure conversation:', e);
    }
    router.push(`/messages?user=${encodeURIComponent(creatorUserId)}`);
  }

  // Creator-only: delete one of your own videos. Server enforces the
  // 1-hour ownership window AND keeps the row soft-deleted so the
  // 3-per-24h post limit still counts it.
  async function handleDelete(videoId: string) {
    if (!confirm('Delete this video? This cannot be undone.')) return;
    const res = await apiFetch('/api/wave/delete', {
      method: 'POST',
      body: JSON.stringify({ videoId }),
    });
    const json = await res.json().catch(() => ({} as any));
    if (res.ok) {
      toast.success('Video deleted');
      setItems((prev) => prev.filter((it) => it.id !== videoId));
    } else {
      toast.error(json.error ?? 'Could not delete video');
    }
    setMenuVideoId(null);
  }

  // Whether the viewer is the creator of a given video.
  function isOwnVideo(item: WaveItem): boolean {
    return Boolean(user && item.creator && item.creator.userId === user.id);
  }

  // Creators can delete their own videos at any time. Drives the
  // "Delete video" option in the More menu.
  function canDelete(item: WaveItem, _nowMs: number): boolean {
    void _nowMs;
    return isOwnVideo(item);
  }

  // Human-readable "X minutes ago" type string used to explain why
  // delete is unavailable when past the 1-hour window.
  function minutesSincePost(item: WaveItem, nowMs: number): number {
    const ms = nowMs - new Date(item.createdAt).getTime();
    return Math.floor(ms / (60 * 1000));
  }

  async function handleReport(videoId: string) {
    if (!confirm('Report this video for review?')) return;
    const res = await apiFetch('/api/wave/report', {
      method: 'POST',
      body: JSON.stringify({ videoId, reason: 'user-reported' }),
    });
    if (res.ok) {
      toast.success('Reported. Thanks for helping keep Mitype safe.');
      setItems((prev) => prev.filter((it) => it.id !== videoId));
    } else {
      toast.error('Could not submit report');
    }
    setMenuVideoId(null);
  }

  // Mobile-friendly save flow. We fetch the watermarked video as a blob
  // then try the Web Share API first (which gives users a "Save to Photos"
  // option on iOS / "Save video" on Android). If that's unavailable, we
  // fall back to a direct download via an object URL.
  async function handleSave(item: WaveItem) {
    if (savingId) return;
    setSavingId(item.id);
    try {
      const res = await fetch(item.videoUrl);
      if (!res.ok) throw new Error('Could not fetch video');
      const blob = await res.blob();
      const filename = `mitype-${item.id}.${blob.type.includes('webm') ? 'webm' : 'mp4'}`;
      const file = new File([blob], filename, { type: blob.type || 'video/mp4' });

      const navAny = navigator as Navigator & {
        share?: (data: ShareData) => Promise<void>;
        canShare?: (data: ShareData) => boolean;
      };

      if (typeof navAny.share === 'function' && navAny.canShare?.({ files: [file] })) {
        try {
          await navAny.share({ files: [file], title: 'Mitype' });
          return;
        } catch (e: any) {
          if (e?.name === 'AbortError') return;
          // Fall through to direct download on other errors.
        }
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast.success('Video saved');
    } catch (err: any) {
      console.error('[wave] save error:', err);
      toast.error('Could not save video');
    } finally {
      setSavingId(null);
    }
  }

  async function handleBlock(creatorId: string) {
    if (!confirm("Block this creator? You won't see their posts again.")) return;
    const res = await apiFetch('/api/wave/block', {
      method: 'POST',
      body: JSON.stringify({ blockedUserId: creatorId }),
    });
    if (res.ok) {
      toast.success('Creator blocked');
      setItems((prev) => prev.filter((it) => it.creator?.userId !== creatorId));
    } else {
      toast.error('Could not block');
    }
    setMenuVideoId(null);
  }

  // Pure formatter — takes an explicit "now" so it can be called from
  // render bodies without violating React 19's purity rules. Callers
  // snapshot Date.now() once per render pass and pass it in.
  function timeRemaining(expiresAt: string, nowMs: number): string {
    const ms = new Date(expiresAt).getTime() - nowMs;
    if (ms <= 0) return 'expiring';
    const hours = Math.floor(ms / (1000 * 60 * 60));
    const minutes = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60));
    if (hours >= 48) return `${Math.floor(hours / 24)}d left`;
    if (hours >= 24) return `1d ${hours - 24}h`;
    if (hours > 0) return `${hours}h ${minutes}m`;
    return `${minutes}m`;
  }

  return (
    <main
      // We opt-out of the global SwipeBackProvider's gesture here
      // because The Wave already runs its own (identical) swipe-left-
      // exit handler. Without this attribute both would fire and we'd
      // pop two pages off the history stack on one swipe.
      data-no-swipe-back="true"
      style={{
        height: '100dvh',
        width: '100vw',
        background: '#0a0604',
        fontFamily: "'Helvetica Neue', Arial, sans-serif",
        position: 'fixed',
        inset: 0,
        overflow: 'hidden',
      }}
    >
      {/* Signal Gate opener: an ocean-blue lattice ripples out from the
          spot the member tapped, then an iris opens onto the feed. */}
      <SignalGateIntro kind="wave" />

      {/* Top bar */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          padding: 'max(16px, env(safe-area-inset-top)) 20px 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          zIndex: 50,
          background: 'linear-gradient(180deg, rgba(0,0,0,0.55) 0%, transparent 100%)',
        }}
      >
        <Link
          href="/dashboard"
          aria-label="Back to dashboard"
          style={{
            color: 'white',
            textDecoration: 'none',
            fontSize: 22,
            fontWeight: 700,
            padding: '6px 10px',
          }}
        >
          ←
        </Link>
        <div
          style={{
            color: 'white',
            fontSize: 18,
            fontWeight: 800,
            letterSpacing: '-0.3px',
            textAlign: 'center',
            maxWidth: '60%',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {categoryFilter ? categoryFilter : 'The Wave'}
        </div>
        <Link
          href="/wave/create"
          aria-label="Post a new video"
          style={{
            background: 'var(--brand-personal)',
            color: 'white',
            textDecoration: 'none',
            fontSize: 22,
            fontWeight: 800,
            padding: '4px 12px 6px',
            borderRadius: 100,
            display: 'inline-block',
            lineHeight: 1,
          }}
        >
          +
        </Link>
      </div>

      {/* Persistent sound toggle — always visible at bottom-left so the
          user has clear control. Browsers force the initial state to
          muted on iOS Safari etc., so we surface this prominently. Once
          the user enables sound, the choice is remembered forever on
          this device via localStorage. */}
      <button
        type="button"
        onClick={soundEnabled ? disableSound : enableSound}
        aria-label={soundEnabled ? 'Mute' : 'Tap to unmute'}
        style={{
          position: 'absolute',
          // Lifted well above the iPhone home indicator + any Safari bottom
          // URL bar so the sound toggle is always in the tap zone.
          bottom: 'calc(max(20px, env(safe-area-inset-bottom)) + 70px)',
          left: 12,
          zIndex: 50,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          background: soundEnabled
            ? 'rgba(0,0,0,0.55)'
            : 'rgba(200,149,108,0.95)',
          border: soundEnabled
            ? '1px solid rgba(255,255,255,0.15)'
            : 'none',
          color: 'white',
          fontSize: soundEnabled ? 18 : 13,
          fontWeight: 700,
          padding: soundEnabled ? '8px 12px' : '10px 16px',
          borderRadius: 100,
          cursor: 'pointer',
          backdropFilter: 'blur(6px)',
          fontFamily: 'inherit',
          boxShadow: soundEnabled
            ? 'none'
            : '0 6px 18px rgba(200,149,108,0.5)',
        }}
      >
        {soundEnabled ? (
          <span aria-hidden="true">🔊</span>
        ) : (
          <>
            <span aria-hidden="true" style={{ fontSize: 18 }}>🔇</span>
            Tap to unmute
          </>
        )}
      </button>

      {/* Scroll container */}
      <div
        ref={containerRef}
        style={{
          height: '100%',
          width: '100%',
          overflowY: 'scroll',
          scrollSnapType: 'y mandatory',
          WebkitOverflowScrolling: 'touch',
          // Pin the touch axis to vertical only — kills the "wobble
          // sideways" feel during swipes and lets the swipe-back
          // gesture coexist with vertical scrolling cleanly.
          touchAction: 'pan-y',
          overscrollBehavior: 'contain',
        }}
      >
        {loading && (
          <div style={{
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'rgba(255,255,255,0.5)',
            fontSize: 15,
          }}>
            Loading the wave…
          </div>
        )}

        {!loading && items.length === 0 && (
          <div style={{
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'white',
            padding: 32,
            textAlign: 'center',
          }}>
            <div style={{ fontSize: 64, marginBottom: 16 }}>🌊</div>
            <h2 style={{ fontSize: 22, fontWeight: 800, margin: '0 0 12px' }}>
              {categoryFilter
                ? `No ${categoryFilter} videos yet`
                : 'The Wave is quiet right now'}
            </h2>
            <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: 15, lineHeight: 1.6, maxWidth: 320, marginBottom: 28 }}>
              {categoryFilter
                ? 'Be the first to tag a video with this category. Or browse the whole feed.'
                : 'Be the first to post a video. Show your craft. Your people are waiting.'}
            </p>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
              <Link
                href="/wave/create"
                style={{
                  background: 'var(--brand-personal)',
                  color: 'white',
                  textDecoration: 'none',
                  fontSize: 16,
                  fontWeight: 700,
                  padding: '14px 32px',
                  borderRadius: 100,
                  boxShadow: '0 8px 24px rgba(200,149,108,0.4)',
                }}
              >
                Post a video
              </Link>
              {categoryFilter && (
                <Link
                  href="/wave"
                  style={{
                    background: 'rgba(255,255,255,0.12)',
                    color: 'white',
                    textDecoration: 'none',
                    fontSize: 16,
                    fontWeight: 700,
                    padding: '14px 28px',
                    borderRadius: 100,
                    border: '1px solid rgba(255,255,255,0.2)',
                  }}
                >
                  See the full Wave
                </Link>
              )}
            </div>
          </div>
        )}

        {items.map((item, index) => {
          // Memory-safe video windowing: keep `src` live only for the
          // active video and a small neighborhood around it. Distant
          // videos get an empty src so the browser releases their
          // decoded buffers — important on long scroll sessions.
          const isWithinWindow = Math.abs(index - activeIndex) <= WINDOW_RADIUS;
          const expiringSoon =
            new Date(item.expiresAt).getTime() - nowMs <= EXPIRING_SOON_MS;
          return (
          <section
            key={item.id}
            data-video-id={item.id}
            onTouchStart={handleSectionTouchStart}
            onTouchEnd={handleSectionTouchEnd}
            style={{
              height: '100%',
              width: '100%',
              scrollSnapAlign: 'start',
              position: 'relative',
              background: '#000',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              // Soft red inset glow when this video is about to expire.
              boxShadow: expiringSoon
                ? 'inset 0 0 0 3px rgba(255,90,90,0.6), inset 0 0 80px rgba(255,90,90,0.2)'
                : 'none',
            }}
          >
            <video
              ref={(el) => {
                if (el) videoRefs.current.set(item.id, el);
                else videoRefs.current.delete(item.id);
              }}
              src={isWithinWindow ? item.videoUrl : undefined}
              loop
              playsInline
              // Tap the video: single-tap pauses/resumes, double-tap likes.
              onClick={(e) => handleVideoTap(item.id, e)}
              onLoadedData={() => {
                // Recovered (or loaded fine): clear any earlier failure.
                videoRetryCounts.current.delete(item.id);
                setFailedVideoIds((prev) => {
                  if (!prev.has(item.id)) return prev;
                  const next = new Set(prev);
                  next.delete(item.id);
                  return next;
                });
              }}
              onError={(e) => {
                // Only count it when a src was actually set.
                if (!isWithinWindow) return;
                // Retry twice with a short wait before giving up, because
                // storage can return a temporary error.
                const tries = videoRetryCounts.current.get(item.id) ?? 0;
                if (tries < 2) {
                  videoRetryCounts.current.set(item.id, tries + 1);
                  const el = e.currentTarget;
                  const wasActive = index === activeIndex;
                  window.setTimeout(() => {
                    if (!el.isConnected) return;
                    el.load();
                    if (wasActive) el.play().catch(() => {});
                  }, 1500 * (tries + 1));
                  return;
                }
                setFailedVideoIds((prev) => {
                  if (prev.has(item.id)) return prev;
                  const next = new Set(prev);
                  next.add(item.id);
                  return next;
                });
              }}
              // Start muted only when sound isn't yet enabled — the
              // IntersectionObserver flips `el.muted = !soundEnabled`
              // and gracefully retries muted if the browser blocks
              // unmuted autoplay.
              muted={!soundEnabled}
              // The playing video and the next one buffer fully so the swipe
              // is instant; the rest only load metadata.
              preload={index === activeIndex || index === activeIndex + 1 ? 'auto' : 'metadata'}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (!v.videoWidth || !v.videoHeight) return;
                const fit = v.videoWidth / v.videoHeight <= 0.85 ? 'cover' : 'contain';
                setFitById((prev) => (prev[item.id] === fit ? prev : { ...prev, [item.id]: fit }));
              }}
              style={{
                width: '100%',
                height: '100%',
                // Portrait videos (phone recordings) fill the whole screen,
                // edge to edge, with no black bars. Wide or square videos are
                // shown whole instead so nothing important is cropped.
                objectFit: fitById[item.id] ?? 'cover',
                background: '#000',
                cursor: 'pointer',
              }}
            />

            {failedVideoIds.has(item.id) && (
              <div
                role="status"
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  color: 'rgba(255,255,255,0.85)',
                  textAlign: 'center',
                  padding: 24,
                  pointerEvents: 'none',
                  zIndex: 5,
                }}
              >
                <span style={{ fontSize: 34 }} aria-hidden="true">🎬</span>
                <span style={{ fontSize: 15, fontWeight: 700 }}>This video could not be played.</span>
                <span style={{ fontSize: 13, opacity: 0.75 }}>Swipe or tap Skip to see the next one.</span>
              </div>
            )}

            {/* Floating hearts spawned by double-tap-to-like. Only
                visible on the active section to avoid stale visuals on
                other sections. */}
            {activeId === item.id && floatingHearts.length > 0 && (
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  inset: 0,
                  pointerEvents: 'none',
                  zIndex: 45,
                }}
              >
                {floatingHearts.map((h) => (
                  <span
                    key={h.id}
                    style={{
                      position: 'absolute',
                      left: h.x,
                      top: h.y,
                      transform: 'translate(-50%, -50%)',
                      fontSize: 80,
                      animation: 'mitype-wave-heart 1s ease-out forwards',
                      filter: 'drop-shadow(0 4px 12px rgba(0,0,0,0.4))',
                    }}
                  >
                    ❤️
                  </span>
                ))}
              </div>
            )}

            {/* Pause overlay — large centered play button shown while
                the user has manually paused this video. Tapping it
                resumes playback (no double-tap detection here. The
                user clearly wants to resume). Uses an inline SVG
                triangle so iOS doesn't render the emoji square. */}
            {pausedId === item.id && (
              <button
                type="button"
                onClick={() => {
                  const el = videoRefs.current.get(item.id);
                  if (el) el.play().catch(() => {});
                  setPausedId(null);
                }}
                aria-label="Resume video"
                style={{
                  position: 'absolute',
                  inset: 0,
                  margin: 'auto',
                  width: 96,
                  height: 96,
                  borderRadius: '50%',
                  background: 'rgba(0,0,0,0.55)',
                  border: '2px solid rgba(255,255,255,0.85)',
                  color: 'white',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  zIndex: 40,
                  backdropFilter: 'blur(4px)',
                  boxShadow: '0 12px 32px rgba(0,0,0,0.45)',
                  // Slight offset so the triangle looks visually centered
                  // inside the circle.
                  paddingLeft: 6,
                }}
              >
                <svg
                  width="38"
                  height="38"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  style={{ display: 'block' }}
                >
                  <polygon points="6,4 20,12 6,20" fill="white" />
                </svg>
              </button>
            )}

            {/* The watermark is baked into edited videos. Videos uploaded
                untouched (original file, perfect sound sync) get it drawn
                here instead, so it never shows twice. */}
            {item.watermarkBaked === false && (
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  top: 'max(124px, calc(env(safe-area-inset-top) + 108px))',
                  left: 18,
                  fontSize: 15,
                  fontWeight: 900,
                  color: 'rgba(255,255,255,0.85)',
                  letterSpacing: '-0.3px',
                  textShadow: '0 1px 3px rgba(0,0,0,0.55)',
                  pointerEvents: 'none',
                }}
              >
                mitype
              </div>
            )}

            {/* Compatibility badge — top-left */}
            {item.compatibility > 0 && (
              <div
                style={{
                  position: 'absolute',
                  top: 'max(76px, calc(env(safe-area-inset-top) + 60px))',
                  left: 16,
                  background: 'rgba(200,149,108,0.95)',
                  color: 'white',
                  padding: '6px 14px',
                  borderRadius: 100,
                  fontSize: 14,
                  fontWeight: 800,
                  letterSpacing: '-0.2px',
                  boxShadow: '0 4px 14px rgba(0,0,0,0.4)',
                }}
              >
                {item.compatibility}% Compatible
              </div>
            )}

            {/* Expires-in badge — top-right. Pulses red when this video
                has under EXPIRING_SOON_MS left to live, creating a
                catch-it-before-it's-gone urgency cue unique to The Wave. */}
            <div
              style={{
                position: 'absolute',
                top: 'max(76px, calc(env(safe-area-inset-top) + 60px))',
                right: 16,
                background: expiringSoon
                  ? 'rgba(255,90,90,0.95)'
                  : 'rgba(0,0,0,0.55)',
                color: 'white',
                padding: '6px 12px',
                borderRadius: 100,
                fontSize: 12,
                fontWeight: expiringSoon ? 800 : 600,
                boxShadow: expiringSoon
                  ? '0 0 0 0 rgba(255,90,90,0.55)'
                  : 'none',
                animation: expiringSoon
                  ? 'mitype-wave-pulse 1.8s ease-out infinite'
                  : undefined,
              }}
            >
              ⏱ {timeRemaining(item.expiresAt, nowMs)}
            </div>

            {/* Category badge */}
            {item.category && (
              <div
                style={{
                  position: 'absolute',
                  top: 'max(120px, calc(env(safe-area-inset-top) + 105px))',
                  left: 16,
                  background: 'rgba(0,0,0,0.55)',
                  color: 'white',
                  padding: '5px 11px',
                  borderRadius: 100,
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                {item.category}
              </div>
            )}

            {/* Creator card — flush to the LEFT edge of the screen.
                NOTE: the caption is intentionally NOT rendered here because
                the editor already bakes a styled caption pill into the
                video frame itself. Rendering it again caused the captions
                to visually collide at the bottom of the screen. */}
            <div
              style={{
                position: 'absolute',
                // Lifted higher so the @username chip and any
                // Shop/Business bridge chip sit above the sound toggle
                // and never overlap the in-video caption pill even
                // when the video is contain-fit with letterboxing.
                bottom: 'calc(max(96px, env(safe-area-inset-bottom) + 88px) + 70px)',
                left: 12,
                right: 80,
                color: 'white',
                pointerEvents: 'auto',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 8,
              }}
            >
              {item.creator && (
                <Link
                  href={`/profile/${item.creator.username}`}
                  style={{
                    color: 'white',
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 10,
                    background: 'rgba(0,0,0,0.45)',
                    padding: '6px 14px 6px 6px',
                    borderRadius: 100,
                    backdropFilter: 'blur(4px)',
                  }}
                >
                  <div
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: '50%',
                      background: 'rgba(255,255,255,0.15)',
                      backgroundImage: item.creator.avatarUrl
                        ? `url(${item.creator.avatarUrl})`
                        : undefined,
                      backgroundSize: 'cover',
                      backgroundPosition: 'center',
                      border: '1.5px solid white',
                      flexShrink: 0,
                    }}
                  />
                  <span style={{ fontWeight: 800, fontSize: 14, letterSpacing: '-0.2px' }}>
                    @{item.creator.username}
                  </span>
                </Link>
              )}
              {item.sharedCategories.length > 0 && (
                <p
                  style={{
                    fontSize: 12,
                    color: 'white',
                    margin: 0,
                    fontWeight: 600,
                    background: 'rgba(0,0,0,0.45)',
                    padding: '5px 12px',
                    borderRadius: 100,
                    display: 'inline-block',
                    backdropFilter: 'blur(4px)',
                  }}
                >
                  ✓ You both create {item.sharedCategories.slice(0, 2).join(' · ')}
                  {item.sharedCategories.length > 2 && ` +${item.sharedCategories.length - 2}`}
                </p>
              )}
              {/* Bridge chips. Only one of the two is non-null at a
                  time. Renders a small soft pill that deep-links to the
                  attached Mi Home Goods listing or the creator's small
                  business. */}
              {item.linkedListing && (
                <Link
                  href={`/home-goods/${item.linkedListing.id}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    color: 'white',
                    textDecoration: 'none',
                    background: 'linear-gradient(135deg, rgba(21,128,61,0.95), rgba(34,197,94,0.95))',
                    padding: '6px 12px',
                    borderRadius: 100,
                    fontSize: 12,
                    fontWeight: 800,
                    boxShadow: '0 6px 18px rgba(21,128,61,0.45)',
                    backdropFilter: 'blur(4px)',
                  }}
                >
                  <span aria-hidden="true">🏡</span>
                  <span style={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    Shop: {item.linkedListing.title}
                  </span>
                  <span aria-hidden="true">→</span>
                </Link>
              )}
              {item.linkedBusiness && item.linkedBusiness.ownerUsername && (
                <Link
                  href={`/business/${item.linkedBusiness.ownerUsername}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    color: 'white',
                    textDecoration: 'none',
                    background: 'linear-gradient(135deg, rgba(139,92,246,0.95), rgba(192,132,252,0.95))',
                    padding: '6px 12px',
                    borderRadius: 100,
                    fontSize: 12,
                    fontWeight: 800,
                    boxShadow: '0 6px 18px rgba(139,92,246,0.4)',
                    backdropFilter: 'blur(4px)',
                  }}
                >
                  <span aria-hidden="true">🏪</span>
                  <span style={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    Visit: {item.linkedBusiness.name}
                  </span>
                  <span aria-hidden="true">→</span>
                </Link>
              )}
            </div>

            {/* Action bar — bottom-right, lifted well clear of the
                home indicator and any browser bottom URL bar so the
                Save button never disappears off-screen on iPhone. */}
            <div
              style={{
                position: 'absolute',
                bottom: 'calc(max(28px, env(safe-area-inset-bottom)) + 70px)',
                right: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 18,
                alignItems: 'center',
              }}
            >
              {/* Like */}
              <button
                type="button"
                onClick={() => handleLike(item.id)}
                aria-label={item.likedByMe ? 'Unlike' : 'Like'}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'white',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 2,
                  padding: 4,
                }}
              >
                <span style={{ fontSize: 32, lineHeight: 1, color: item.likedByMe ? '#ff4f6d' : 'white' }}>
                  {item.likedByMe ? '❤️' : '🤍'}
                </span>
                <span style={{ fontSize: 11, fontWeight: 700, color: 'white' }}>
                  {item.likeCount}
                </span>
              </button>

              {/* Chat — opens (or creates) a 1:1 conversation with the
                  creator inside the messages center. Hidden on your
                  own videos. */}
              {item.creator && !isOwnVideo(item) && (
                <button
                  type="button"
                  onClick={() => handleChat(item.creator!.userId)}
                  aria-label="Message creator"
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'white',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 2,
                    padding: 4,
                    fontFamily: 'inherit',
                  }}
                >
                  <span style={{ fontSize: 32, lineHeight: 1 }}>💬</span>
                  <span style={{ fontSize: 11, fontWeight: 700 }}>Chat</span>
                </button>
              )}

              {/* "Why this video?" — explains the compatibility match.
                  This is the Mitype differentiator: it shows users
                  exactly WHY the algorithm surfaced this creator. Only
                  meaningful when there's something to show. */}
              {(item.compatibility > 0 || item.sharedCategories.length > 0) && (
                <button
                  type="button"
                  onClick={() => setWhyVideoId(item.id)}
                  aria-label="Why this video?"
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'white',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 2,
                    padding: 4,
                    fontFamily: 'inherit',
                  }}
                >
                  <span
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: '50%',
                      border: '2px solid white',
                      fontSize: 16,
                      fontWeight: 800,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      lineHeight: 1,
                    }}
                  >
                    i
                  </span>
                  <span style={{ fontSize: 11, fontWeight: 700 }}>Why</span>
                </button>
              )}

              {/* Dismiss */}
              <button
                type="button"
                onClick={() => handleDismiss(item.id)}
                aria-label="Skip this video"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'white',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 2,
                  padding: 4,
                }}
              >
                <span style={{ fontSize: 30, lineHeight: 1 }}>✕</span>
                <span style={{ fontSize: 11, fontWeight: 700 }}>Skip</span>
              </button>

              {/* Save — fetches the watermarked video and offers it via the
                  share sheet (iOS "Save to Photos") or a direct download. */}
              <button
                type="button"
                onClick={() => handleSave(item)}
                disabled={savingId === item.id}
                aria-label="Save this video"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'white',
                  cursor: savingId === item.id ? 'wait' : 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 2,
                  padding: 4,
                  opacity: savingId === item.id ? 0.6 : 1,
                }}
              >
                <span style={{ fontSize: 28, lineHeight: 1 }}>
                  {savingId === item.id ? '⏳' : '⬇️'}
                </span>
                <span style={{ fontSize: 11, fontWeight: 700 }}>
                  {savingId === item.id ? 'Saving' : 'Save'}
                </span>
              </button>

              {/* More */}
              <button
                type="button"
                onClick={() => setMenuVideoId(menuVideoId === item.id ? null : item.id)}
                aria-label="More options"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'white',
                  cursor: 'pointer',
                  padding: 4,
                }}
              >
                <span style={{ fontSize: 24, lineHeight: 1, fontWeight: 800 }}>⋯</span>
              </button>
            </div>

            {/* More menu */}
            {menuVideoId === item.id && (
              <div
                style={{
                  position: 'absolute',
                  bottom: 130,
                  right: 16,
                  background: 'rgba(20,14,8,0.95)',
                  borderRadius: 14,
                  padding: 8,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  zIndex: 60,
                  boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
                }}
              >
                {/* OWN video: always surface the Delete state so the
                    creator understands the 1-hour window. Clickable
                    inside the window, greyed-out + explanatory outside. */}
                {isOwnVideo(item) ? (
                  canDelete(item, nowMs) ? (
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      style={{ ...menuButtonStyle, color: '#ff6b6b', fontWeight: 700 }}
                    >
                      🗑️ Delete video
                    </button>
                  ) : (
                    <div
                      style={{
                        ...menuButtonStyle,
                        color: 'rgba(255,255,255,0.55)',
                        cursor: 'default',
                        whiteSpace: 'normal',
                        maxWidth: 220,
                        lineHeight: 1.4,
                      }}
                    >
                      🗑️ Delete window closed
                      <div style={{ fontSize: 11, marginTop: 2, fontWeight: 400 }}>
                        Posted {minutesSincePost(item, nowMs)} min ago. Videos can only
                        be deleted within 1 hour of posting. This video will
                        auto-expire 30 days after posting.
                      </div>
                    </div>
                  )
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => handleReport(item.id)}
                      style={menuButtonStyle}
                    >
                      🚩 Report video
                    </button>
                    {item.creator && (
                      <button
                        type="button"
                        onClick={() => handleBlock(item.creator!.userId)}
                        style={menuButtonStyle}
                      >
                        🚫 Block creator
                      </button>
                    )}
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setMenuVideoId(null)}
                  style={{ ...menuButtonStyle, color: 'rgba(255,255,255,0.6)' }}
                >
                  Cancel
                </button>
              </div>
            )}
          </section>
          );
        })}

        {hasMore && items.length > 0 && (
          <div
            data-sentinel="true"
            style={{
              height: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'rgba(255,255,255,0.5)',
              fontSize: 14,
            }}
          >
            Loading more…
          </div>
        )}
      </div>

      {/* "Why this video?" panel — the compatibility narrative.
          This is the Mitype-specific feature that sets the feed apart:
          we explain why this creator was surfaced to the viewer. */}
      {whyVideoId && (() => {
        const v = items.find((it) => it.id === whyVideoId);
        if (!v) return null;
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Why this video?"
            onClick={() => setWhyVideoId(null)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0,0,0,0.65)',
              backdropFilter: 'blur(6px)',
              zIndex: 200,
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'center',
              padding: 16,
              paddingBottom: 'max(24px, env(safe-area-inset-bottom))',
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: 440,
                background: 'linear-gradient(180deg, rgba(26,18,8,0.95) 0%, rgba(40,24,12,0.95) 100%)',
                border: '1px solid rgba(200,149,108,0.35)',
                borderRadius: 24,
                padding: 24,
                color: 'white',
                boxShadow: '0 24px 60px rgba(0,0,0,0.6)',
              }}
            >
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 16,
              }}>
                <h2 style={{ margin: 0, fontSize: 20, fontWeight: 900, letterSpacing: '-0.3px' }}>
                  Why this video?
                </h2>
                <button
                  type="button"
                  onClick={() => setWhyVideoId(null)}
                  aria-label="Close"
                  style={{
                    background: 'rgba(255,255,255,0.1)',
                    border: 'none',
                    color: 'white',
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    fontSize: 16,
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  ✕
                </button>
              </div>

              <p style={{
                color: 'rgba(255,255,255,0.7)',
                fontSize: 13,
                margin: '0 0 18px',
                lineHeight: 1.4,
              }}>
                We surface videos from creators who line up with what you
                make. Here&rsquo;s the match for this one:
              </p>

              {/* Compatibility bar */}
              <div style={{
                background: 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: 16,
                padding: '14px 16px',
                marginBottom: 12,
              }}>
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 8,
                }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: 'rgba(255,255,255,0.85)' }}>
                    Compatibility score
                  </span>
                  <span style={{
                    fontSize: 16,
                    fontWeight: 900,
                    color: 'var(--brand-personal)',
                    letterSpacing: '-0.3px',
                  }}>
                    {v.compatibility}%
                  </span>
                </div>
                <div style={{
                  height: 6,
                  borderRadius: 100,
                  background: 'rgba(255,255,255,0.08)',
                  overflow: 'hidden',
                }}>
                  <div style={{
                    width: `${Math.min(100, v.compatibility)}%`,
                    height: '100%',
                    background: 'linear-gradient(90deg, var(--brand-personal) 0%, var(--brand-personal-light) 100%)',
                    transition: 'width 0.4s ease',
                  }} />
                </div>
              </div>

              {/* Shared categories */}
              {v.sharedCategories.length > 0 ? (
                <div style={{
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.08)',
                  borderRadius: 16,
                  padding: '14px 16px',
                  marginBottom: 12,
                }}>
                  <div style={{
                    fontSize: 11,
                    fontWeight: 800,
                    color: 'rgba(255,255,255,0.6)',
                    textTransform: 'uppercase',
                    letterSpacing: '1.2px',
                    marginBottom: 10,
                  }}>
                    You both create
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {v.sharedCategories.map((c) => (
                      <span
                        key={c}
                        style={{
                          background: 'rgba(200,149,108,0.2)',
                          border: '1px solid rgba(200,149,108,0.4)',
                          color: '#ffd5b3',
                          padding: '5px 12px',
                          borderRadius: 100,
                          fontSize: 12,
                          fontWeight: 700,
                        }}
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <div style={{
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.08)',
                  borderRadius: 16,
                  padding: '14px 16px',
                  marginBottom: 12,
                  fontSize: 13,
                  color: 'rgba(255,255,255,0.7)',
                }}>
                  You don&rsquo;t share categories yet. But recency and the
                  community&rsquo;s overall energy bring this onto your feed.
                </div>
              )}

              {/* Category of this video */}
              {v.category && (
                <div style={{
                  fontSize: 13,
                  color: 'rgba(255,255,255,0.75)',
                  marginBottom: 16,
                  lineHeight: 1.4,
                }}>
                  Tagged as <strong style={{ color: 'white' }}>{v.category}</strong>.
                </div>
              )}

              {v.creator?.bio && (
                <div style={{
                  fontSize: 13,
                  color: 'rgba(255,255,255,0.75)',
                  lineHeight: 1.5,
                  borderTop: '1px solid rgba(255,255,255,0.08)',
                  paddingTop: 14,
                }}>
                  About @{v.creator.username}: <em style={{ color: 'rgba(255,255,255,0.9)' }}>
                    &ldquo;{v.creator.bio.slice(0, 160)}{v.creator.bio.length > 160 ? '…' : ''}&rdquo;
                  </em>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Undo Skip toast — 5-second window after a Skip to bring the
          video back, with a thin progress bar showing time remaining. */}
      {undoSkip && (
        <div
          style={{
            position: 'fixed',
            bottom: 'max(80px, calc(env(safe-area-inset-bottom) + 72px))',
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(20,14,8,0.95)',
            border: '1px solid rgba(200,149,108,0.35)',
            borderRadius: 100,
            padding: '10px 12px 10px 18px',
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            color: 'white',
            zIndex: 150,
            boxShadow: '0 10px 32px rgba(0,0,0,0.55)',
            overflow: 'hidden',
            backdropFilter: 'blur(8px)',
          }}
        >
          <span style={{ fontSize: 13, fontWeight: 700 }}>Skipped</span>
          <button
            type="button"
            onClick={handleUndoSkip}
            style={{
              background: 'var(--brand-personal)',
              border: 'none',
              borderRadius: 100,
              color: 'white',
              fontSize: 13,
              fontWeight: 800,
              padding: '8px 18px',
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            Undo
          </button>
          {/* Progress bar showing time remaining. */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: 0,
              bottom: 0,
              height: 2,
              background: 'rgba(200,149,108,0.85)',
              animation: `mitype-wave-undobar ${UNDO_SKIP_WINDOW_MS}ms linear forwards`,
              width: '100%',
              transformOrigin: 'left',
            }}
          />
        </div>
      )}

      {/* Global keyframes for floating heart, pulse, and undo-bar. */}
      <style>{`
        @keyframes mitype-wave-heart {
          0% { transform: translate(-50%, -50%) scale(0.6); opacity: 0; }
          25% { transform: translate(-50%, -50%) scale(1.3); opacity: 1; }
          100% { transform: translate(-50%, -90%) scale(0.9); opacity: 0; }
        }
        @keyframes mitype-wave-pulse {
          0% { box-shadow: 0 0 0 0 rgba(255,90,90,0.55); }
          70% { box-shadow: 0 0 0 12px rgba(255,90,90,0); }
          100% { box-shadow: 0 0 0 0 rgba(255,90,90,0); }
        }
        @keyframes mitype-wave-undobar {
          0% { transform: scaleX(1); }
          100% { transform: scaleX(0); }
        }
      `}</style>

      {showTutorial && <WaveTutorial onDismiss={handleTutorialDone} />}

      {/* One-time intro to all the new Wave gestures + features.
          Independent from the original first-visit WaveTutorial above. */}
      <FeatureTutorial
        storageKey="mitype-wave-features-v1"
        eyebrow="New in The Wave"
        slides={[
          {
            icon: '❤️',
            title: 'Double-tap to like',
            body: 'See something you love? Just double-tap the video. A heart floats up and the like saves automatically.',
          },
          {
            icon: '⏸️',
            title: 'Tap to pause',
            body: 'One tap pauses the video. The play button appears in the middle. Tap it (or the video) again to resume.',
          },
          {
            icon: '👈',
            title: 'Swipe left to exit',
            body: 'A quick swipe from right to left dismisses The Wave and takes you back to where you came from. Works on every page.',
          },
          {
            icon: '🔊',
            title: 'Tap to unmute',
            body: 'Videos start muted because of phone autoplay rules. Tap the gold "Tap to unmute" pill at the bottom-left once. Sound stays on for every video, every visit.',
          },
          {
            icon: 'ⓘ',
            title: 'Why this video?',
            body: "Tap the small ⓘ on the right side to see exactly why we surfaced this creator. Shared categories, your compatibility score, and a bit about who they are.",
          },
          {
            icon: '↩️',
            title: 'Undo Skip',
            body: "Tapped Skip by mistake? A small Undo pill pops up for 5 seconds at the bottom. Tap it and the video reappears right where it was.",
          },
          {
            icon: '⏱️',
            title: 'Expiring soon',
            body: 'Every Wave video lives 30 days. When less than a day remains, the timer badge pulses red and the video glows red around the edge. Catch it before it disappears.',
          },
          {
            icon: '🌊',
            title: 'Fresh Wave avatars',
            body: 'Any avatar with a bronze glow has a fresh Wave video posted today. Tap it to dive straight into that creator’s feed. Works on Discover, on profile pages, and your own dashboard.',
          },
        ]}
      />
          <FeatureInfoButton featureKey="wave" />
    </main>
  );
}

const menuButtonStyle: React.CSSProperties = {
  background: 'transparent',
  border: 'none',
  color: 'white',
  fontSize: 14,
  padding: '12px 16px',
  textAlign: 'left',
  cursor: 'pointer',
  fontFamily: 'inherit',
  fontWeight: 600,
  whiteSpace: 'nowrap',
};
