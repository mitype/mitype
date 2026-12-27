'use client';
// Multiplayer state for the lobby, over Supabase Realtime.
//
// One channel per lobby instance (lobby-1, lobby-2, ...). Presence says who
// is in the room; broadcast "pose" events carry movement. Poses go into a
// ref Map (not React state) so 3D components can read them every frame
// without re-rendering. Only the roster (who is here) and names live in state.
//
// This is a separate channel from the app-wide "mitype-online-users"
// presence in app/lib/usePresence.ts and never touches it.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabaseClient';
import { cleanLook, sameLook, type Look } from './avatarLook';
import { cleanCups, wireCup, type Cup } from './clubCups';
import { decodePose, instanceName, instanceRank, poseToWire, INSTANCE_CAP, MAX_INSTANCES, type Pose } from './lobbyMath';
import { heartbeatMs, setPeople } from './crowd';

/** Someone's latest pose and when it arrived, plus the one before (for smooth movement). */
export interface RemoteSample { pose: Pose; at: number; prev: { x: number; z: number; at: number } | null; /** See rideAlong in canoes.ts. */ sent?: { x: number; z: number } }
/** Receives a game message and the id of whoever sent it. */
export type GameListener = (message: Record<string, unknown>, from: string) => void;
export type LobbyStatus = 'connecting' | 'live' | 'error';

interface PresenceMeta { joined_at?: string; look?: unknown; cups?: unknown }

function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** Someone walked in (after you arrived), with their username. */
export type ArrivalListener = (id: string, username: string) => void;

/** Arrivals are announced once you have been in the room this long (the people already here are not). */
const ANNOUNCE_AFTER_MS = 3000;
const NO_CUPS: readonly Cup[] = [];
const cupsKey = (cups: readonly Cup[]) => JSON.stringify(cups.map(wireCup));

export function useLobbyChannel(userId: string, blocked: ReadonlySet<string>, look: Look, onArrive?: ArrivalListener, cups: readonly Cup[] = NO_CUPS) {
  const [instance, setInstance] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<LobbyStatus>('connecting');
  const [peers, setPeers] = useState<string[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  // Everyone's look, as they shared it (checked before use).
  const [looks, setLooks] = useState<Record<string, Look>>({});
  // Your own look, for presence: read when joining, re-sent when it changes.
  const lookRef = useRef(look);
  // Cups each person has left around (see clubCups.ts), shared like looks.
  const [cupsOf, setCupsOf] = useState<Record<string, Cup[]>>({});
  const cupsRef = useRef(cups);
  const sentCups = useRef(cupsKey(cups));
  const stampRef = useRef('');

  const samples = useRef(new Map<string, RemoteSample>());
  const channelRef = useRef<RealtimeChannel | null>(null);
  const liveRef = useRef(false);
  const asked = useRef(new Set<string>());
  const gameListeners = useRef(new Set<GameListener>());
  // Arrivals: announced only after the first few seconds, once their name is known.
  const arriveRef = useRef(onArrive);
  useEffect(() => { arriveRef.current = onArrive; }, [onArrive]);
  const announceFrom = useRef(Infinity);
  const lastPose = useRef<{ pose: Pose; at: number } | null>(null);
  const sendRef = useRef<(pose: Pose) => void>(() => {});
  const waitingForName = useRef(new Set<string>());
  const knownNames = useRef<Record<string, string>>({});

  useEffect(() => {
    const map = samples.current;
    const stamp = new Date().toISOString();
    stampRef.current = stamp;
    let closed = false;

    const ch = supabase.channel(instanceName(instance), {
      config: { presence: { key: userId }, broadcast: { self: false } },
    });

    ch.on('presence', { event: 'sync' }, () => {
      if (closed) return;
      const state = ch.presenceState() as Record<string, PresenceMeta[]>;
      const entries = Object.entries(state).map(([key, metas]) => ({
        key,
        joinedAt: metas?.[0]?.joined_at ?? stamp,
      }));
      // Room full and I arrived late: move to the next instance.
      if (instanceRank(entries, userId) >= INSTANCE_CAP && instance < MAX_INSTANCES) {
        closed = true;
        setStatus('connecting');
        setPeers([]);
        setInstance(instance + 1);
        return;
      }
      const ids = entries
        .map((e) => e.key)
        .filter((k) => k !== userId && !blocked.has(k))
        .sort();
      for (const id of [...map.keys()]) if (!ids.includes(id)) map.delete(id);
      setPeople(ids.length + 1);
      setPeers((prev) => (sameList(prev, ids) ? prev : ids));
      setCupsOf((prev) => {
        const next: Record<string, Cup[]> = {};
        for (const id of ids) {
          const metas = state[id];
          const c = cleanCups(metas?.[metas.length - 1]?.cups);
          if (c.length) next[id] = c;
        }
        return JSON.stringify(next) === JSON.stringify(prev) ? prev : next;
      });
      setLooks((prev) => {
        const next: Record<string, Look> = {};
        for (const id of ids) {
          const metas = state[id];
          const l = cleanLook(metas?.[metas.length - 1]?.look);
          if (l) next[id] = l;
        }
        const same = Object.keys(next).length === Object.keys(prev).length
          && Object.entries(next).every(([id, l]) => sameLook(l, prev[id]));
        return same ? prev : next;
      });
    });

    ch.on('presence', { event: 'join' }, ({ key, currentPresences }) => {
      if (closed || !key || key === userId || blocked.has(key)) return;
      // Already here (they changed their look, or a second tab): not an arrival.
      if (Array.isArray(currentPresences) && currentPresences.length > 0) return;
      // they see nobody until they hear from us: say where we are, not all at the same moment
      window.setTimeout(() => { const l = lastPose.current; if (!closed && l) sendRef.current(l.pose); }, 200 + Math.random() * 1500);
      if (performance.now() < announceFrom.current) return;
      const name = knownNames.current[key];
      if (name) arriveRef.current?.(key, name);
      else waitingForName.current.add(key);
    });

    ch.on('broadcast', { event: 'pose' }, ({ payload }) => {
      if (closed) return;
      const p = payload as Record<string, unknown> | undefined;
      const id = typeof p?.id === 'string' ? p.id : '';
      if (!id || id === userId || blocked.has(id)) return;
      const pose = decodePose(p);
      if (!pose) return;
      const old = map.get(id);
      map.set(id, { pose, at: performance.now(), prev: old ? { x: old.pose.x, z: old.pose.z, at: old.at } : null });
    });

    // Game messages (chess moves, pool shots and so on); see games/gameStore.ts.
    ch.on('broadcast', { event: 'game' }, ({ payload }) => {
      if (closed) return;
      const p = payload as Record<string, unknown> | undefined;
      const from = typeof p?.from === 'string' ? p.from : '';
      if (!p || !from || from === userId || blocked.has(from)) return;
      for (const listen of gameListeners.current) listen(p, from);
    });

    ch.subscribe((s) => {
      if (closed) return;
      if (s === 'SUBSCRIBED') {
        liveRef.current = true;
        announceFrom.current = performance.now() + ANNOUNCE_AFTER_MS;
        setStatus('live');
        void ch.track({ joined_at: stamp, look: lookRef.current, cups: cupsRef.current.map(wireCup) });
      } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') {
        liveRef.current = false;
        setStatus('error');
      } else if (s === 'CLOSED') {
        liveRef.current = false;
      }
    });

    channelRef.current = ch;
    return () => {
      closed = true;
      liveRef.current = false;
      channelRef.current = null;
      map.clear();
      void ch.untrack().catch(() => {});
      void supabase.removeChannel(ch);
    };
  }, [userId, instance, blocked, attempt]);

  // Changed your look, or put a cup down, while inside: tell everyone (same join time).
  useEffect(() => {
    const key = cupsKey(cups);
    if (sameLook(lookRef.current, look) && key === sentCups.current) return;
    lookRef.current = look;
    cupsRef.current = cups;
    sentCups.current = key;
    const ch = channelRef.current;
    if (ch && liveRef.current) void ch.track({ joined_at: stampRef.current, look, cups: cups.map(wireCup) }).catch(() => {});
  }, [look, cups]);

  // Look up usernames for anyone new. Never trust names sent by other clients.
  useEffect(() => {
    const missing = peers.filter((id) => !asked.current.has(id));
    if (missing.length === 0) return;
    missing.forEach((id) => asked.current.add(id));
    let cancelled = false;
    // A local test seat key looks like "<user id>~2"; look up the real id.
    const baseOf = (id: string) => id.split('~')[0];
    supabase
      .from('profiles')
      .select('user_id, username')
      .in('user_id', [...new Set(missing.map(baseOf))])
      .then(({ data }) => {
        if (cancelled || !data) return;
        const byId = new Map((data as Array<{ user_id: string; username: string | null }>).map((r) => [r.user_id, r.username]));
        for (const id of missing) {
          const u = byId.get(baseOf(id));
          if (!u) continue;
          knownNames.current[id] = u;
          if (waitingForName.current.delete(id)) arriveRef.current?.(id, u);
        }
        setNames((prev) => {
          const next = { ...prev };
          for (const id of missing) {
            const u = byId.get(baseOf(id));
            if (u) next[id] = u;
          }
          return next;
        });
      });
    return () => { cancelled = true; };
  }, [peers]);

  const sendPose = useCallback((pose: Pose) => {
    const ch = channelRef.current;
    if (!ch || !liveRef.current) return;
    lastPose.current = { pose, at: Date.now() };
    void ch.send({ type: 'broadcast', event: 'pose', payload: { id: userId, ...poseToWire(pose) } });
  }, [userId]);
  useEffect(() => { sendRef.current = sendPose; }, [sendPose]);

  // Heartbeat: a hidden tab stops drawing frames, so it stops sending poses.
  // Resend the last one every few seconds so others keep this person in the
  // room (and keep their voice connection) instead of timing them out.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const last = lastPose.current;
      if (last && Date.now() - last.at >= heartbeatMs()) sendPose(last.pose);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [sendPose]);

  const sendGame = useCallback((message: Record<string, unknown>) => {
    const ch = channelRef.current;
    if (!ch || !liveRef.current) return;
    void ch.send({ type: 'broadcast', event: 'game', payload: { ...message, from: userId } });
  }, [userId]);

  const onGame = useCallback((listen: GameListener) => {
    const set = gameListeners.current;
    set.add(listen);
    return () => { set.delete(listen); };
  }, []);

  const retry = useCallback(() => {
    setStatus('connecting');
    setAttempt((n) => n + 1);
  }, []);

  return { status, peers, names, looks, cupsOf, samples, sendPose, sendGame, onGame, retry, instance };
}
