// Cups in Seven Oaks: Bunny serves your drink on the bar counter in front of
// you, and when you put a drink down it stays where you left it: on the
// nearest table or counter, or on the floor at your feet. Everyone sees the
// cups (they travel with your presence), until you pick them up again or
// leave the club. Pure (no React, no three.js), so the tests can check it.

import { BAR, LOUNGES, PIT_TABLE, floorHeightAt } from './clubLayout';
import { BOOTHS } from './games/stations';
import { HIGH_TABLE, TOPIC_TABLES } from './socialMath';
import { clampToRoom } from './lobbyMath';
import { LOUNGE_TABLE, QUIET } from './gardenLayout';

export type CupKind = 'coffee' | 'lemonade' | 'water' | 'oaks';
const KINDS: readonly CupKind[] = ['coffee', 'lemonade', 'water', 'oaks'];

export interface Cup {
  id: string;
  k: CupKind;
  x: number;
  /** Height of the surface it stands on (0 on the floor). */
  y: number;
  z: number;
  /** Just served by Bunny (slides along the counter when it appears). */
  s?: boolean;
}

/** Most cups one person can leave around; the oldest is cleared away after that. */
export const MAX_CUPS = 3;
/** How close you need to be to pick a cup up. */
export const PICK_REACH = 2.0;
/** How close a table or counter must be to put a cup on it (otherwise the floor). */
export const SURFACE_REACH = 1.9;

export interface Surface { id: string; x: number; z: number; h: number; w?: number; d?: number; r?: number }

export const SURFACES: readonly Surface[] = [
  { id: 'bar', x: (BAR.x0 + BAR.x1) / 2, z: (BAR.z0 + BAR.z1) / 2, w: BAR.x1 - BAR.x0, d: BAR.z1 - BAR.z0, h: BAR.height },
  { id: 'pit', x: PIT_TABLE.x, z: PIT_TABLE.z, w: PIT_TABLE.w, d: PIT_TABLE.d, h: PIT_TABLE.h },
  ...TOPIC_TABLES.filter((t) => t.high).map((t) => ({ id: t.id, x: t.x, z: t.z, r: HIGH_TABLE.r, h: HIGH_TABLE.h })),
  ...LOUNGES.map((l, i) => ({ id: `lounge-${i}`, x: l.table.x, z: l.table.z, w: l.table.w, d: l.table.d, h: l.table.h })),
  ...BOOTHS.map((b, i) => ({ id: `booth-${i}`, x: b.table.x, z: b.table.z, w: 0.9, d: 0.5, h: 0.4 })),
  { id: 'terrace', x: LOUNGE_TABLE.x, z: LOUNGE_TABLE.z, w: LOUNGE_TABLE.w, d: LOUNGE_TABLE.d, h: LOUNGE_TABLE.h },
  { id: 'quiet', x: QUIET.table.x, z: QUIET.table.z, r: QUIET.table.r, h: QUIET.table.h },
];

const EDGE = 0.1;

/** The closest spot on a surface's top to (x, z), a little in from the edge. */
function spotOn(s: Surface, x: number, z: number): { x: number; z: number; distance: number } {
  if (s.r !== undefined) {
    const dx = x - s.x;
    const dz = z - s.z;
    const d = Math.hypot(dx, dz) || 1e-6;
    const k = Math.min(d, s.r - EDGE) / d;
    const px = s.x + dx * k;
    const pz = s.z + dz * k;
    return { x: px, z: pz, distance: Math.max(0, d - s.r) };
  }
  const hw = (s.w ?? 0) / 2;
  const hd = (s.d ?? 0) / 2;
  const px = Math.min(Math.max(x, s.x - hw + EDGE), s.x + hw - EDGE);
  const pz = Math.min(Math.max(z, s.z - hd + EDGE), s.z + hd - EDGE);
  const ox = Math.max(0, Math.abs(x - s.x) - hw);
  const oz = Math.max(0, Math.abs(z - s.z) - hd);
  return { x: px, z: pz, distance: Math.hypot(ox, oz) };
}

/** Moves a spot along a little until it is clear of other cups. */
function clearOf(x: number, z: number, others: readonly Cup[], y: number): [number, number] {
  let px = x;
  let pz = z;
  for (let i = 0; i < 8; i++) {
    const hit = others.find((c) => Math.abs(c.y - y) < 0.05 && Math.hypot(c.x - px, c.z - pz) < 0.11);
    if (!hit) break;
    const a = i * 2.4;
    px = x + Math.cos(a) * 0.12 * (1 + i / 3);
    pz = z + Math.sin(a) * 0.12 * (1 + i / 3);
  }
  return [px, pz];
}

/**
 * Where a drink goes when you put it down, standing at (x, z) and facing
 * `yaw` (the camera's yaw: forward is (-sin yaw, -cos yaw)).
 */
export function placeCup(x: number, z: number, yaw: number, others: readonly Cup[] = []): { x: number; y: number; z: number } {
  let best: { s: Surface; x: number; z: number; distance: number } | null = null;
  for (const s of SURFACES) {
    const p = spotOn(s, x, z);
    if (p.distance <= SURFACE_REACH && (!best || p.distance < best.distance)) best = { s, ...p };
  }
  if (best) {
    const [px, pz] = clearOf(best.x, best.z, others, best.s.h);
    return { x: px, y: best.s.h, z: pz };
  }
  // the floor, just in front of your feet (or at your feet, if something stands in front of you)
  let fx = x - Math.sin(yaw) * 0.45;
  let fz = z - Math.cos(yaw) * 0.45;
  if (SURFACES.some((s) => spotOn(s, fx, fz).distance < 0.25)) {
    fx = x;
    fz = z;
  }
  const [cx, cz] = clampToRoom(fx, fz, 0);
  // the floor you are standing on: the fire deck outside is a little raised
  const y = cx > 12 ? floorHeightAt(cx, cz) : 0;
  const [px, pz] = clearOf(cx, cz, others, y);
  return { x: px, y, z: pz };
}

/** Where Bunny sets a drink down for you: the customer side of the counter, level with you. */
export function servedSpot(z: number, others: readonly Cup[] = []): { x: number; y: number; z: number } {
  const sz = Math.min(Math.max(z, BAR.z0 + 0.3), BAR.z1 - 0.3);
  const [px, pz] = clearOf(BAR.x1 - 0.14, sz, others, BAR.height);
  return { x: px, y: BAR.height, z: pz };
}

/** Bunny's side of the counter, where a served drink starts its slide. */
export const SERVE_FROM_X = BAR.x0 + 0.15;

/** Your nearest cup within reach, if any. */
export function cupNear(cups: readonly Cup[], x: number, z: number, reach = PICK_REACH): Cup | null {
  let best: Cup | null = null;
  let bestD = reach;
  for (const c of cups) {
    const d = Math.hypot(c.x - x, c.z - z);
    if (d <= bestD) { best = c; bestD = d; }
  }
  return best;
}

/** Adds a cup, clearing away the oldest beyond the limit. */
export function withCup(cups: readonly Cup[], cup: Cup): Cup[] {
  return [...cups, cup].slice(-MAX_CUPS);
}

const round = (v: number) => Math.round(v * 100) / 100;

/** A cup for sending to others (short numbers). */
export function wireCup(c: Cup): Cup {
  return { id: c.id, k: c.k, x: round(c.x), y: round(c.y), z: round(c.z), ...(c.s ? { s: true } : {}) };
}

/** Checks cups that came from another device. */
export function cleanCups(raw: unknown): Cup[] {
  if (!Array.isArray(raw)) return [];
  const out: Cup[] = [];
  for (const r of raw.slice(0, MAX_CUPS)) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    const k = o.k as CupKind;
    const x = Number(o.x);
    const y = Number(o.y);
    const z = Number(o.z);
    if (typeof o.id !== 'string' || o.id.length > 40 || !KINDS.includes(k)) continue;
    if (![x, y, z].every(Number.isFinite)) continue;
    // somewhere people can actually be, give or take a table's width
    const [cx, cz] = clampToRoom(x, z, 0);
    if (Math.hypot(cx - x, cz - z) > 0.9 || y < 0 || y > 1.5) continue;
    out.push({ id: o.id, k, x, y, z, ...(o.s === true ? { s: true } : {}) });
  }
  return out;
}
